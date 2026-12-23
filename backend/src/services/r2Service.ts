import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  ListPartsCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  ListMultipartUploadsCommand,
  HeadObjectCommand,
  _Object,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import logger from '../utils/logger';
import { invalidateFileList } from '../utils/listCache';
import { deleteRecordsForRoom } from '../utils/multipartStore';
import { LockObjectMetadata, readLockMeta, ptSizeOf } from '../utils/lockFormat';
import { maskKey, maskRoomId } from '../utils/logRedact';

/** 썸네일 객체 프리픽스 (룸 프리픽스 밖에 두어 목록 API에 노출되지 않게 한다) */
const THUMB_PREFIX = 'thumbs';
/** 썸네일 MIME 타입 (JPEG: 모든 브라우저 canvas가 인코딩 가능) */
const THUMB_CONTENT_TYPE = 'image/jpeg';
/** S3 DeleteObjects 한 번에 삭제 가능한 최대 키 수 */
const DELETE_BATCH_SIZE = 1000;

/** 배치 presign 요청 항목 */
export interface UploadRequest {
  fileName: string;
  contentType: string;
  /** 바이트 단위 파일 크기. 있으면 presigned URL 서명에 Content-Length로 묶는다 */
  size?: number;
}

/** 배치 presign 응답 항목 */
export interface UploadTarget {
  uploadUrl: string;
  fileUrl: string;
  fileName: string;
  thumbUploadUrl?: string;
  thumbUrl?: string;
}

/** 잠금 파일 목록 항목 */
export interface LockedFileEntry { id: string; size: number; ctSize: number; lastModified: string }

/**
 * Cloudflare R2 서비스
 *
 * S3 호환 API를 사용하여 R2와 상호작용합니다.
 * Presigned URL을 생성하여 프론트엔드에서 직접 업로드할 수 있게 합니다.
 * 다운로드는 퍼블릭 URL을 통해 직접 접근합니다.
 */
class R2Service {
  private client: S3Client;
  /** 프록시 스트림 업로드 전용: 길이를 모르는 스트림에 체크섬을 계산하려다 실패하지 않도록 필요할 때만 계산 */
  private streamClient: S3Client;
  private bucketName: string;
  private publicUrl: string;
  /** 비밀번호 잠금 파일 전용 비공개 버킷. 설정되지 않으면 잠금 기능은 꺼진다 */
  private lockedBucketName: string | null;

  /** 룸별 총 용량 캐시 (짧은 TTL). 업로드 완료·삭제·정리 시 무효화/보정한다 */
  private sizeCache = new Map<string, { size: number; expires: number }>();
  private sizeInflight = new Map<string, Promise<number>>();
  /** 룸별 잠금 파일 목록 캐시 */
  private lockedListCache = new Map<string, { files: LockedFileEntry[]; expires: number }>();

  /** 비어 있음이 확인된 룸 (roomId → 확인 시각). 쓰기·presign이 일어나면 즉시 지운다 */
  private static readonly NAME_HOLD_MS = 60 * 1000;
  private knownEmpty = new Map<string, number>();
  static readonly KNOWN_EMPTY_TTL_MS = 15 * 60_000;

  /** 최근에 확인한 결과 룸에 공개·잠금 객체가 하나도 없고 그 뒤 쓰기도 없었다면 true */
  isKnownEmpty(roomId: string): boolean {
    const at = this.knownEmpty.get(roomId);
    if (at === undefined) return false;
    if (Date.now() - at > R2Service.KNOWN_EMPTY_TTL_MS) { this.knownEmpty.delete(roomId); return false; }
    return true;
  }

  /** 룸 용량 캐시 TTL(ms) */
  static readonly SIZE_CACHE_TTL_MS = 30_000;
  static readonly LOCKED_LIST_TTL_MS = 5_000;
  static readonly CACHE_MAX_ENTRIES = 5_000;

  /** 룸 용량·잠금 목록 캐시를 버린다 (파일이 바뀌었을 때) */
  invalidateRoomSize(roomId: string): void {
    this.sizeCache.delete(roomId);
    this.sizeInflight.delete(roomId);
    this.lockedListCache.delete(roomId);
    this.knownEmpty.delete(roomId);
    invalidateFileList(roomId);
  }

  /** 캐시된 용량에 증감분을 더한다 (직접 업로드 승인 직후 등). 캐시가 없으면 아무것도 안 한다 */
  adjustRoomSize(roomId: string, delta: number): void {
    const hit = this.sizeCache.get(roomId);
    if (hit) hit.size = Math.max(0, hit.size + delta);
    this.knownEmpty.delete(roomId);
    invalidateFileList(roomId);
  }

  private pruneCaches(): void {
    const now = Date.now();
    for (const [k, v] of this.sizeCache) if (v.expires <= now) this.sizeCache.delete(k);
    for (const [k, v] of this.lockedListCache) if (v.expires <= now) this.lockedListCache.delete(k);
    for (const [k, at] of this.knownEmpty) if (now - at > R2Service.KNOWN_EMPTY_TTL_MS) this.knownEmpty.delete(k);
    for (const m of [this.sizeCache, this.lockedListCache, this.knownEmpty] as Array<Map<string, unknown>>) {
      while (m.size > R2Service.CACHE_MAX_ENTRIES) {
        const first = m.keys().next().value;
        if (first === undefined) break;
        m.delete(first);
      }
    }
  }

  constructor() {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const bucketName = process.env.R2_BUCKET_NAME;
    const publicUrl = process.env.R2_PUBLIC_URL;

    if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
      throw new Error('R2 환경 변수가 설정되지 않았습니다');
    }

    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    this.streamClient = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });

    this.bucketName = bucketName;
    this.publicUrl = publicUrl;
    this.lockedBucketName = process.env.R2_LOCKED_BUCKET_NAME || null;
  }

  /**
   * 파일명을 정리합니다 (원본 파일명 유지, URL-safe 처리)
   */
  sanitizeFileName(originalFileName: string): string {
    if (!originalFileName || typeof originalFileName !== 'string') {
      return 'unnamed_file';
    }

    // 확장자 분리
    let baseName = originalFileName;
    let extension = '';
    const lastDot = originalFileName.lastIndexOf('.');
    if (lastDot !== -1 && lastDot !== 0) {
      baseName = originalFileName.slice(0, lastDot);
      extension = originalFileName.slice(lastDot);
    } else if (lastDot === 0) {
      // .jpg 같은 경우 (확장자만 있는 경우)
      extension = originalFileName;
      baseName = '';
    }

    // 공백, 탭, 줄바꿈을 언더스코어로 변환
    let sanitized = baseName.replace(/\s+/g, '_');

    // 모든 언어의 글자·결합 부호·숫자와 점, 하이픈, 언더스코어만 허용한다 (주소에는 인코딩해서 넣는다).
    // 프런트 utils/editTarget.js 의 storedNameOf 와 같은 규칙이어야 한다
    sanitized = sanitized.replace(/[^\p{L}\p{M}\p{N}._-]/gu, '');

    // 빈 문자열이면 기본값 사용
    if (!sanitized) {
      sanitized = 'unnamed_file';
    }

    // 파일명 길이 제한 (확장자 포함 255자)
    const maxBaseLength = 255 - extension.length;
    if (sanitized.length > maxBaseLength) {
      // 글자 하나가 두 칸을 쓰는 문자(서로게이트 쌍)의 가운데에서 잘리면 반쪽을 버린다
      sanitized = sanitized.slice(0, maxBaseLength).replace(/[\uD800-\uDBFF]$/, '');
    }

    return sanitized + extension;
  }

  /** 방금 내준 저장 이름. 아직 올라가지 않은 이름을 다른 파일에 또 주지 않기 위한 메모리 기록 (키 → 크기·만료) */
  private issuedNames = new Map<string, { size: number | null; until: number }>();

  /**
   * 방에서 겹치지 않는 저장 이름들을 정한다. 이미 있으면 "이름_2.ext"처럼 번호를 붙인다.
   * 같은 이름·같은 크기로 방금 내준 이름은, 올라간 파일이 없으면 다시 준다(실패 뒤 다시 시도).
   * overwrite 인 파일(편집기의 덮어쓰기 저장)은 이름을 그대로 쓴다.
   */
  async reserveFileNames(
    roomId: string,
    files: Array<{ fileName: string; size?: unknown; overwrite?: unknown }>,
    holdMs: number = R2Service.NAME_HOLD_MS
  ): Promise<string[]> {
    const wants = files.map((f) => this.sanitizeFileName(f.fileName));
    if (files.every((f) => f.overwrite === true)) return wants;

    const prefix = `${roomId}/`;
    let taken = new Set<string>();
    try {
      taken = new Set((await this.listAllKeys(prefix)).map((k) => k.slice(prefix.length)));
    } catch (error) {
      // 목록을 못 읽어도 업로드는 막지 않는다 (이때는 방금 내준 이름만 피한다)
      logger.warn(`[R2Service] 이름 겹침 확인 실패: ${error instanceof Error ? error.name : 'error'}`);
    }
    const now = Date.now();
    for (const [k, v] of this.issuedNames) if (v.until <= now) this.issuedNames.delete(k);

    const inBatch = new Set<string>();
    return wants.map((want, i) => {
      if (files[i].overwrite === true) return want;
      const size = typeof files[i].size === 'number' ? (files[i].size as number) : null;
      const free = (name: string): boolean => {
        if (taken.has(name) || inBatch.has(name)) return false;
        const issued = this.issuedNames.get(prefix + name);
        return !issued || (size !== null && issued.size === size);
      };
      const dot = want.lastIndexOf('.');
      const base = dot > 0 ? want.slice(0, dot) : want;
      const ext = dot > 0 ? want.slice(dot) : '';
      let name = want;
      for (let n = 2; !free(name); n++) name = this.sanitizeFileName(`${base.slice(0, 255 - ext.length - 8)}_${n}${ext}`);
      inBatch.add(name);
      this.issuedNames.set(prefix + name, { size, until: now + holdMs });
      return name;
    });
  }

  /** 취소된 업로드의 이름을 다시 쓸 수 있게 한다 */
  releaseFileName(key: string): void {
    this.issuedNames.delete(key);
  }

  /** 파일이 남아 있는 공개 범위 방 ID (서버를 다시 켠 뒤 삭제 예약을 되살릴 때 쓴다). 1:1·그룹 방은 빼고 돌려준다 */
  async listOpenRoomIds(): Promise<string[]> {
    const ids = new Set<string>();
    const buckets = [this.bucketName, ...(this.lockedBucketName ? [this.lockedBucketName] : [])];
    for (const bucket of buckets) {
      let continuationToken: string | undefined;
      do {
        const res = await this.client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: 'room-', Delimiter: '/', ContinuationToken: continuationToken })
        );
        for (const p of res.CommonPrefixes || []) if (p.Prefix) ids.add(p.Prefix.replace(/\/$/, ''));
        continuationToken = res.NextContinuationToken;
      } while (continuationToken);
    }
    return [...ids];
  }

  /**
   * 파일명을 생성합니다 (하위 호환성을 위해 유지)
   * @deprecated sanitizeFileName을 사용하세요
   */
  generateFileName(originalFileName: string): string {
    return this.sanitizeFileName(originalFileName);
  }

  /**
   * 파일의 공개 URL을 생성합니다
   */
  getFileUrl(roomId: string, fileName: string): string {
    return `${this.publicUrl}/${roomId}/${fileName}`;
  }

  /** 썸네일 객체 키 (thumbs/{roomId}/{fileName}.jpg) */
  getThumbKey(roomId: string, fileName: string): string {
    return `${THUMB_PREFIX}/${roomId}/${fileName}.jpg`;
  }

  /** 썸네일 공개 URL */
  getThumbUrl(roomId: string, fileName: string): string {
    return `${this.publicUrl}/${this.getThumbKey(roomId, fileName)}`;
  }

  /**
   * 여러 파일의 업로드 Presigned URL을 한 번에 생성합니다.
   * 이미지(image/*)에는 썸네일 업로드 URL(image/jpeg)을 함께 돌려줍니다.
   */
  async getUploadPresignedUrls(
    roomId: string,
    files: UploadRequest[],
    expiresIn: number = 3600
  ): Promise<UploadTarget[]> {
    this.knownEmpty.delete(roomId);
    const names = await this.reserveFileNames(roomId, files);
    return Promise.all(
      files.map(async ({ contentType, size }, i) => {
        const safeName = names[i];
        const target: UploadTarget = await this.getUploadPresignedUrl(roomId, safeName, contentType, expiresIn, size);

        if (contentType.startsWith('image/')) {
          const thumbCommand = new PutObjectCommand({
            Bucket: this.bucketName,
            Key: this.getThumbKey(roomId, safeName),
            ContentType: THUMB_CONTENT_TYPE,
          });
          target.thumbUploadUrl = await getSignedUrl(this.client, thumbCommand, { expiresIn });
          target.thumbUrl = this.getThumbUrl(roomId, safeName);
        }

        return target;
      })
    );
  }

  /**
   * 브라우저가 네이티브로 다운로드하도록 Content-Disposition: attachment가 서명된
   * 다운로드용 Presigned URL을 생성합니다 (기존 객체에도 동작).
   */
  async getDownloadPresignedUrl(
    roomId: string,
    fileName: string,
    expiresIn: number = 600
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: `${roomId}/${fileName}`,
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    });

    return getSignedUrl(this.client, command, { expiresIn });
  }

  /** 프리픽스 아래 모든 객체 키를 페이지네이션을 따라 전부 수집합니다 */
  private async listAllKeys(prefix: string, bucket: string = this.bucketName): Promise<string[]> {
    const keys: string[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );
      for (const obj of response.Contents || []) {
        if (obj.Key && !obj.Key.endsWith('/')) {
          keys.push(obj.Key);
        }
      }
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    return keys;
  }

  /** 키 목록을 DeleteObjects 최대 크기 단위로 나눠 삭제합니다 */
  private async deleteKeys(keys: string[], bucket: string = this.bucketName): Promise<void> {
    for (const k of keys) this.issuedNames.delete(k); // 지운 이름은 바로 다시 쓸 수 있다
    for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
      const chunk = keys.slice(i, i + DELETE_BATCH_SIZE);
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        })
      );
    }
  }

  /**
   * 업로드용 Presigned URL을 생성합니다
   */
  async getUploadPresignedUrl(
    roomId: string,
    fileName: string,
    contentType: string,
    expiresIn: number = 3600,
    size?: number
  ): Promise<{ uploadUrl: string; fileUrl: string; fileName: string }> {
    this.knownEmpty.delete(roomId);
    const key = `${roomId}/${fileName}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: contentType,
      // size가 있으면 Content-Length를 서명에 포함시켜, 다른 크기의 PUT은 R2가 거절한다
      ...(size !== undefined ? { ContentLength: size } : {}),
    });

    const uploadUrl = await getSignedUrl(this.client, command, { expiresIn });

    logger.info(`[R2Service] 업로드 Presigned URL 생성: ${maskKey(key)}`);

    return {
      uploadUrl,
      fileUrl: this.getFileUrl(roomId, fileName),
      fileName,
    };
  }

  /**
   * 특정 룸의 파일 목록을 불러옵니다
   */
  async loadFiles(
    roomId: string,
    options: { limit?: number; continuationToken?: string } = {}
  ): Promise<{
    files: Array<{
      name: string;
      url: string;
      size: number;
      lastModified: string;
    }>;
    nextToken?: string;
  }> {
    const { limit = 100, continuationToken } = options;
    // 토큰은 정렬된 목록에서의 offset(문자열). 숫자가 아니면 첫 페이지로 취급한다.
    const parsedOffset = Number.parseInt(continuationToken ?? '', 10);
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;

    logger.info(`[R2Service] 파일 로드 시작: ${maskRoomId(roomId)} (offset=${offset}, limit=${limit})`);

    // R2의 ListObjectsV2는 키(이름)순이라 MaxKeys로 자르면 최신 파일이 뒤 페이지에 숨는다.
    // 룸 크기는 제한돼 있으므로 프리픽스의 객체를 전부 모은 뒤 최신순으로 정렬해 페이지를 자른다.
    const objects = await this.listAllObjects(`${roomId}/`);

    const sorted = objects
      .filter((obj) => obj.Key && !obj.Key.endsWith('/'))
      .map((obj) => {
        const fileName = obj.Key!.split('/').pop()!;
        return {
          name: fileName,
          url: this.getFileUrl(roomId, fileName),
          size: obj.Size || 0,
          lastModified: obj.LastModified?.toISOString() || new Date().toISOString(),
        };
      })
      .sort((a, b) => b.lastModified.localeCompare(a.lastModified));

    const files = sorted.slice(offset, offset + limit);
    const nextOffset = offset + limit;

    logger.info(`[R2Service] 파일 로드 완료: ${files.length}개 / 전체 ${sorted.length}개`);

    return {
      files,
      nextToken: nextOffset < sorted.length ? String(nextOffset) : undefined,
    };
  }

  /** 프리픽스 아래 모든 객체(키·크기·수정시각)를 페이지네이션을 따라 전부 수집합니다 */
  private async listAllObjects(prefix: string, bucket: string = this.bucketName): Promise<_Object[]> {
    const objects: _Object[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );
      objects.push(...(response.Contents || []));
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    return objects;
  }

  /**
   * 파일을 직접 업로드합니다 (서버를 통한 업로드)
   */
  async uploadFile(
    roomId: string,
    fileName: string,
    buffer: Buffer,
    contentType: string
  ): Promise<{ fileUrl: string; fileName: string }> {
    const key = `${roomId}/${fileName}`;

    logger.info(`[R2Service] 직접 업로드 시작: ${maskKey(key)}, 크기: ${buffer.length} bytes`);

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    });

    await this.client.send(command);
    this.invalidateRoomSize(roomId);

    logger.info(`[R2Service] 직접 업로드 완료: ${maskKey(key)}`);

    return {
      fileUrl: this.getFileUrl(roomId, fileName),
      fileName,
    };
  }

  /**
   * 스트림으로 업로드합니다 (빠른 보내기: 서버 임시 파일 → R2). 크기를 알아야 한다
   */
  async uploadFileStream(
    roomId: string,
    fileName: string,
    body: NodeJS.ReadableStream,
    size: number,
    contentType: string
  ): Promise<{ fileUrl: string; fileName: string }> {
    const key = `${roomId}/${fileName}`;
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Body: body as any,
      ContentLength: size,
      ContentType: contentType,
    }));
    this.invalidateRoomSize(roomId);
    logger.info(`[R2Service] 스트림 업로드 완료: ${maskKey(key)} (${size} bytes)`);
    return { fileUrl: this.getFileUrl(roomId, fileName), fileName };
  }

  /**
   * 파일을 삭제합니다 (원본과 썸네일을 한 번의 요청으로 함께 삭제)
   */
  async deleteFile(roomId: string, fileName: string): Promise<void> {
    const key = `${roomId}/${fileName}`;

    logger.info(`[R2Service] 파일 삭제 시작: ${maskKey(key)}`);

    await this.deleteKeys([key, this.getThumbKey(roomId, fileName)]);
    this.invalidateRoomSize(roomId);

    logger.info(`[R2Service] 파일 삭제 완료: ${maskKey(key)}`);
  }

  /**
   * 룸의 모든 파일(과 썸네일)을 삭제합니다. 반환값은 삭제된 원본 파일 수입니다.
   */
  async deleteAllFiles(roomId: string, opts: { includeLocked?: boolean } = {}): Promise<number> {
    const includeLocked = opts.includeLocked ?? true;
    logger.info(`[R2Service] 룸 전체 파일 삭제 시작: ${maskRoomId(roomId)}`);

    // 진행 중 멀티파트는 미완료 파트가 저장 용량을 차지하므로 먼저 중단한다
    const abortedCount = await this.abortRoomMultipartUploads(roomId);
    deleteRecordsForRoom(roomId);

    const [fileKeys, thumbKeys] = await Promise.all([
      this.listAllKeys(`${roomId}/`),
      this.listAllKeys(`${THUMB_PREFIX}/${roomId}/`),
    ]);

    const lockedCount = includeLocked ? await this.deleteAllLockedFiles(roomId) : 0;
    this.invalidateRoomSize(roomId);

    if (fileKeys.length === 0 && thumbKeys.length === 0) {
      logger.info(`[R2Service] 삭제할 파일이 없습니다 (중단한 멀티파트 ${abortedCount}개, 잠긴 파일 ${lockedCount}개)`);
      return lockedCount;
    }

    await this.deleteKeys([...fileKeys, ...thumbKeys]);

    logger.info(`[R2Service] 전체 삭제 완료: ${fileKeys.length}개 파일, ${thumbKeys.length}개 썸네일, 멀티파트 ${abortedCount}개 중단`);

    return fileKeys.length + lockedCount;
  }

  // === 멀티파트 업로드 ===

  /** 멀티파트 업로드를 시작한다. 키는 단일 업로드와 같은 `${roomId}/${sanitized}` */
  async createMultipartUpload(
    roomId: string,
    fileName: string,
    contentType: string,
    opts: { size?: number; overwrite?: boolean } = {}
  ): Promise<{ uploadId: string; key: string; fileName: string }> {
    this.knownEmpty.delete(roomId);
    // 큰 파일은 올리는 데 오래 걸리므로 이름을 1시간 잡아 둔다 (취소하면 푼다)
    const [safeName] = await this.reserveFileNames(roomId, [{ fileName, ...opts }], 60 * 60 * 1000);
    const key = `${roomId}/${safeName}`;
    const res = await this.client.send(
      new CreateMultipartUploadCommand({ Bucket: this.bucketName, Key: key, ContentType: contentType })
    );
    if (!res.UploadId) throw new Error('UploadId를 받지 못했습니다');
    logger.info(`[R2Service] 멀티파트 시작: ${maskKey(key)}`);
    return { uploadId: res.UploadId, key, fileName: safeName };
  }

  /** 파트 업로드 presigned URL (Content-Length 서명) */
  async signUploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    contentLength: number,
    expiresIn: number = 3600,
    bucket: string = this.bucketName
  ): Promise<string> {
    const command = new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      ContentLength: contentLength,
    });
    return getSignedUrl(this.client, command, { expiresIn });
  }

  /**
   * 파트를 서버 경유 스트림으로 업로드한다 (R2 직접 접속이 막힌 망용 프록시). 길이를 알아야 한다.
   * 스트림을 그대로 R2로 흘려보내므로 서버 메모리에 파트를 쌓지 않는다. ETag를 돌려준다.
   */
  async uploadPartStream(
    key: string,
    uploadId: string,
    partNumber: number,
    body: NodeJS.ReadableStream,
    contentLength: number,
    bucket: string = this.bucketName
  ): Promise<string> {
    const res = await this.streamClient.send(new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Body: body as any,
      ContentLength: contentLength,
    }));
    if (!res.ETag) throw new Error('파트 ETag를 받지 못했습니다');
    return res.ETag;
  }

  /** 업로드된 파트 목록 (페이지네이션 전체) */
  async listParts(
    key: string,
    uploadId: string,
    bucket: string = this.bucketName
  ): Promise<Array<{ PartNumber: number; ETag: string; Size: number }>> {
    const parts: Array<{ PartNumber: number; ETag: string; Size: number }> = [];
    let marker: string | undefined;
    do {
      const res = await this.client.send(
        new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker })
      );
      for (const p of res.Parts || []) {
        if (p.PartNumber !== undefined && p.ETag) {
          parts.push({ PartNumber: p.PartNumber, ETag: p.ETag, Size: p.Size ?? 0 });
        }
      }
      marker = res.IsTruncated ? String(res.NextPartNumberMarker) : undefined;
    } while (marker);
    return parts;
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: Array<{ PartNumber: number; ETag: string }>,
    bucket: string = this.bucketName
  ): Promise<void> {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })) },
      })
    );
    this.invalidateRoomSize(key.split('/')[0]);
  }

  async abortMultipartUpload(key: string, uploadId: string, bucket: string = this.bucketName): Promise<void> {
    this.releaseFileName(key);
    await this.client.send(
      new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId })
    );
  }

  /** 객체 크기(HeadObject). 없으면 null */
  async getObjectSize(key: string, bucket: string = this.bucketName): Promise<number | null> {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return res.ContentLength ?? 0;
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return null;
      throw error;
    }
  }

  /** 단일 객체 삭제 (원본 키 그대로) */
  async deleteObjectKey(key: string, bucket: string = this.bucketName): Promise<void> {
    await this.deleteKeys([key], bucket);
    this.invalidateRoomSize(key.split('/')[0]);
  }

  /** 프리픽스 아래 진행 중 멀티파트를 모두 Abort한다. 중단한 개수를 반환 */
  async abortRoomMultipartUploads(roomId: string, bucket: string = this.bucketName): Promise<number> {
    let aborted = 0;
    let keyMarker: string | undefined;
    let uploadIdMarker: string | undefined;
    do {
      const res = await this.client.send(
        new ListMultipartUploadsCommand({
          Bucket: bucket,
          Prefix: `${roomId}/`,
          KeyMarker: keyMarker,
          UploadIdMarker: uploadIdMarker,
        })
      );
      for (const u of res.Uploads || []) {
        if (!u.Key || !u.UploadId) continue;
        try {
          await this.abortMultipartUpload(u.Key, u.UploadId, bucket);
          aborted++;
        } catch (error) {
          logger.warn(`[R2Service] 멀티파트 Abort 실패: ${maskKey(u.Key)}`, error);
        }
      }
      keyMarker = res.IsTruncated ? res.NextKeyMarker : undefined;
      uploadIdMarker = res.IsTruncated ? res.NextUploadIdMarker : undefined;
    } while (keyMarker || uploadIdMarker);
    return aborted;
  }

  /**
   * 룸의 총 파일 용량을 바이트 단위로 반환합니다
   */
  async getRoomTotalSize(roomId: string): Promise<number> {
    const now = Date.now();
    const hit = this.sizeCache.get(roomId);
    if (hit && hit.expires > now) return hit.size;
    const pending = this.sizeInflight.get(roomId);
    if (pending) return pending;

    let emptyObserved = false;
    const p = (async () => {
      // 1000개 제한 없이 프리픽스의 모든 객체를 합산한다 (loadFiles와 같은 필터)
      const objects = await this.listAllObjects(`${roomId}/`);
      const publicSize = objects
        .filter((obj) => obj.Key && !obj.Key.endsWith('/'))
        .reduce((sum, obj) => sum + (obj.Size || 0), 0);
      const lockedFiles = await this.listLockedFiles(roomId);
      const lockedSize = lockedFiles.reduce((sum, f) => sum + f.ctSize, 0);
      emptyObserved = objects.every((obj) => !obj.Key || obj.Key.endsWith('/')) && lockedFiles.length === 0;
      return publicSize + lockedSize;
    })();
    this.sizeInflight.set(roomId, p);
    try {
      const size = await p;
      // 조회 중 무효화됐다면(inflight가 지워짐) 오래된 값을 캐시하지 않는다
      if (this.sizeInflight.get(roomId) === p) {
        this.sizeCache.set(roomId, { size, expires: Date.now() + R2Service.SIZE_CACHE_TTL_MS });
        if (emptyObserved) this.knownEmpty.set(roomId, Date.now());
        this.pruneCaches();
      }
      return size;
    } finally {
      if (this.sizeInflight.get(roomId) === p) this.sizeInflight.delete(roomId);
    }
  }

  // === 비밀번호 잠금 파일 (비공개 버킷) ===

  /** 잠금 기능 사용 가능 여부 (R2_LOCKED_BUCKET_NAME 설정 시) */
  isLockedEnabled(): boolean {
    return !!this.lockedBucketName;
  }

  /** 잠금 버킷 이름. 꺼져 있으면 예외 */
  getLockedBucket(): string {
    if (!this.lockedBucketName) throw new Error('잠금 버킷이 설정되지 않았습니다');
    return this.lockedBucketName;
  }

  /** 잠금 멀티파트 시작. 키는 `${roomId}/${id}`, 잠금 메타데이터를 객체 메타데이터로 저장한다 */
  async createLockedMultipartUpload(
    roomId: string,
    id: string,
    metadata: LockObjectMetadata
  ): Promise<{ uploadId: string; key: string }> {
    this.knownEmpty.delete(roomId);
    const key = `${roomId}/${id}`;
    const res = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.getLockedBucket(),
        Key: key,
        ContentType: 'application/octet-stream',
        Metadata: metadata,
      })
    );
    if (!res.UploadId) throw new Error('UploadId를 받지 못했습니다');
    logger.info(`[R2Service] 잠금 멀티파트 시작: ${maskKey(key)}`);
    return { uploadId: res.UploadId, key };
  }

  /** 잠금 객체 메타데이터와 암호문 크기. 없거나 형식이 아니면 null */
  async getLockedObject(roomId: string, id: string): Promise<{ meta: LockObjectMetadata; ctSize: number } | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({ Bucket: this.getLockedBucket(), Key: `${roomId}/${id}` })
      );
      const meta = readLockMeta(res.Metadata);
      if (!meta) return null;
      return { meta, ctSize: res.ContentLength ?? 0 };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return null;
      throw error;
    }
  }

  /** 잠금 객체 다운로드 presigned URL (짧게: 기본 60초) */
  async getLockedDownloadUrl(roomId: string, id: string, expiresIn: number = 60): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.getLockedBucket(), Key: `${roomId}/${id}` });
    return getSignedUrl(this.client, command, { expiresIn });
  }

  /**
   * 잠금 객체(암호문) 본문 스트림. 없으면 null.
   * R2 직접 접속이 막힌 망에서 우리 도메인으로 받게 할 때 쓴다 (서버는 암호문만 흘려보낸다).
   */
  async getLockedObjectStream(
    roomId: string,
    id: string
  ): Promise<{ body: NodeJS.ReadableStream; contentLength?: number } | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.getLockedBucket(), Key: `${roomId}/${id}` })
      );
      if (!res.Body) return null;
      return { body: res.Body as NodeJS.ReadableStream, contentLength: res.ContentLength };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return null;
      throw error;
    }
  }

  /** 룸의 잠금 파일 목록 (꺼져 있으면 빈 배열). size는 평문 크기, ctSize는 저장 크기 */
  async listLockedFiles(roomId: string): Promise<LockedFileEntry[]> {
    if (!this.lockedBucketName) return [];
    const cached = this.lockedListCache.get(roomId);
    if (cached && cached.expires > Date.now()) return cached.files;
    const files = await this.listLockedFilesUncached(roomId);
    this.lockedListCache.set(roomId, { files, expires: Date.now() + R2Service.LOCKED_LIST_TTL_MS });
    this.pruneCaches();
    return files;
  }

  private async listLockedFilesUncached(roomId: string): Promise<LockedFileEntry[]> {
    const objects = await this.listAllObjects(`${roomId}/`, this.getLockedBucket());
    return objects
      .filter((obj) => obj.Key && !obj.Key.endsWith('/'))
      .map((obj) => {
        const ctSize = obj.Size || 0;
        return {
          id: obj.Key!.split('/').pop()!,
          size: ptSizeOf(ctSize),
          ctSize,
          lastModified: obj.LastModified?.toISOString() || new Date().toISOString(),
        };
      })
      .sort((a, b) => b.lastModified.localeCompare(a.lastModified));
  }

  /** 잠금 파일 하나 삭제 */
  async deleteLockedFile(roomId: string, id: string): Promise<void> {
    await this.deleteKeys([`${roomId}/${id}`], this.getLockedBucket());
    this.invalidateRoomSize(roomId);
  }

  // === 작은 JSON 객체 (비공개 버킷, 텍스트 대기열 등) ===

  /** 비공개 버킷에 작은 JSON 객체를 쓴다 */
  async putLockedJson(key: string, value: unknown): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.getLockedBucket(),
        Key: key,
        Body: JSON.stringify(value),
        ContentType: 'application/json',
      })
    );
  }

  /** 비공개 버킷의 JSON 객체를 읽는다. 없으면 null */
  async getLockedJson(key: string): Promise<unknown> {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.getLockedBucket(), Key: key }));
      const text = await res.Body?.transformToString();
      return text ? JSON.parse(text) : null;
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return null;
      throw error;
    }
  }

  /** 비공개 버킷에서 프리픽스 아래 키 목록 */
  async listLockedKeys(prefix: string): Promise<string[]> {
    return this.listAllKeys(prefix, this.getLockedBucket());
  }

  /** 비공개 버킷의 키들을 지운다 */
  async deleteLockedKeys(keys: string[]): Promise<void> {
    if (keys.length > 0) await this.deleteKeys(keys, this.getLockedBucket());
  }

  /** 룸의 잠금 파일·진행 중 잠금 멀티파트를 모두 정리한다. 삭제한 파일 수 반환 (꺼져 있으면 0) */
  async deleteAllLockedFiles(roomId: string): Promise<number> {
    if (!this.lockedBucketName) return 0;
    await this.abortRoomMultipartUploads(roomId, this.lockedBucketName);
    const keys = await this.listAllKeys(`${roomId}/`, this.getLockedBucket());
    if (keys.length > 0) await this.deleteKeys(keys, this.lockedBucketName);
    this.invalidateRoomSize(roomId);
    return keys.length;
  }
}

// 싱글톤 인스턴스
let r2ServiceInstance: R2Service | null = null;

export const getR2Service = (): R2Service => {
  if (!r2ServiceInstance) {
    r2ServiceInstance = new R2Service();
  }
  return r2ServiceInstance;
};

export { R2Service };
