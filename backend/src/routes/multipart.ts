import type { Express, Request, RequestHandler, Response } from 'express';
import { randomBytes } from 'crypto';
import { Transform, pipeline } from 'stream';
import { getR2Service } from '../services/r2Service';
import { rejectPrivateRoom } from '../middleware/rejectPrivateRoom';
import { hasPrivateRoomPrefix } from '../utils/privateRoom';
import { requireRoomToken } from '../middleware/roomAuth';
import logger from '../utils/logger';
import { recordUploader, Sender } from '../utils/uploaderStore';
import { recordContentHash } from '../utils/contentHashStore';
import { recordFolderFile, FolderInput } from '../utils/folderStore';
import { getMaxFileSizeBytes, checkRoomSize } from '../utils/uploadLimits';
import {
    MULTIPART_PART_SIZE,
    MAX_PART_COUNT,
    MAX_SIGN_PARTS,
    MultipartRecord,
    computePartCount,
    partLength,
    putRecord,
    getRecord,
    deleteRecord,
    reservedBytesForRoom,
} from '../utils/multipartStore';
import {
    quotaKeyFromRequest,
    reserveDailyQuota,
    releaseDailyQuota,
    dailyQuotaFailureBody,
} from '../utils/dailyQuota';
import { LOCK_PART_SIZE, ctSizeOf, ptSizeOf, normalizeLockMeta } from '../utils/lockFormat';
import { maskKey } from '../utils/logRedact';

/**
 * 같은 핸들러를 일반 업로드와 비밀번호 잠금 업로드가 함께 쓴다.
 * 잠금 업로드는 비공개 버킷에 `${roomId}/${랜덤 id}`로 저장되고, size는 암호문 크기다.
 */
export interface MultipartVariant {
    basePath: string;
    locked: boolean;
    partSize: number;
}

export const NORMAL_MULTIPART: MultipartVariant = { basePath: '/api/r2/multipart', locked: false, partSize: MULTIPART_PART_SIZE };
export const LOCKED_MULTIPART: MultipartVariant = { basePath: '/api/r2/locked/multipart', locked: true, partSize: LOCK_PART_SIZE };

/** 변형별 저장 크기 상한 (잠금은 암호문 크기 기준) */
const maxStoredSize = (variant: MultipartVariant): number =>
    variant.locked ? ctSizeOf(getMaxFileSizeBytes()) : getMaxFileSizeBytes();

/** 변형에 맞는 버킷 인자. 일반 업로드는 인자를 넘기지 않는다(기본 버킷) */
const bucketArg = (variant: MultipartVariant): [] | [string] =>
    variant.locked ? [getR2Service().getLockedBucket()] : [];

const SIGN_EXPIRES_SEC = 3600;

/**
 * 프록시 파트 업로드 동시 처리 상한. 파트는 스트림으로 R2에 흘려보내 메모리에 쌓이지 않지만,
 * 소켓·R2 연결 고갈을 막기 위해 서버 전체와 IP(룸 토큰 사용자 묶음)별로 제한한다. 넘으면 429(클라이언트가 재시도).
 */
export const PROXY_PART_MAX_CONCURRENT = 16;
export const PROXY_PART_MAX_CONCURRENT_PER_IP = 6;
/** 파트 본문이 이 시간 동안 한 바이트도 안 오면 끊는다 */
export const PROXY_PART_IDLE_MS = 30_000;
/** 테스트에서 PROXY_PART_IDLE_MS_OVERRIDE로 짧게 줄일 수 있다 (요청 시점에 읽음) */
const proxyPartIdleMs = (): number => Number(process.env.PROXY_PART_IDLE_MS_OVERRIDE) || PROXY_PART_IDLE_MS;
let proxyInFlight = 0;
const proxyInFlightByIp = new Map<string, number>();
export const resetProxyPartLimiter = (): void => { proxyInFlight = 0; proxyInFlightByIp.clear(); };

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** 키가 `${roomId}/{파일명}` 형태(하위 경로 없음)인지 */
const keyBelongsToRoom = (roomId: string, key: string): boolean =>
    key.startsWith(`${roomId}/`) && key.length > roomId.length + 1 && !key.slice(roomId.length + 1).includes('/');

const isNoSuchUpload = (error: unknown): boolean => (error as { name?: string })?.name === 'NoSuchUpload';

/** CompleteMultipartUpload가 클라이언트 입력 문제(잘못된 파트/순서 등)로 거절된 경우 */
const CLIENT_PART_ERRORS = new Set(['InvalidPart', 'InvalidPartOrder', 'EntityTooSmall', 'MalformedXML', 'InvalidRequest', 'InvalidArgument']);
const isClientPartError = (error: unknown): boolean => {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e?.name && CLIENT_PART_ERRORS.has(e.name)) return true;
    const status = e?.$metadata?.httpStatusCode;
    return typeof status === 'number' && status >= 400 && status < 500 && status !== 403 && status !== 429;
};

function fail(res: Response, status: number, error: string, code: string): void {
    res.status(status).json({ error, code });
}

/**
 * 요청의 uploadId/key에 해당하는 레코드를 찾는다.
 * - 레코드가 있으면 소유 룸·키 일치를 확인한다 (다른 룸이면 403).
 * - 서버 재시작 등으로 레코드가 없으면 key 접두사 검증 후, size가 주어진 경우 레코드를 복원한다.
 *   복원 레코드는 일일 한도 예약이 없다(recovered).
 * 응답을 이미 보냈으면 null.
 */
function resolveRecord(
    req: Request,
    res: Response,
    opts: { requireSize: boolean },
    variant: MultipartVariant
): { record: MultipartRecord | null; roomId: string; uploadId: string; key: string } | null {
    const { roomId, uploadId, key, size } = req.body ?? {};
    if (!isNonEmptyString(roomId) || !isNonEmptyString(uploadId) || !isNonEmptyString(key)) {
        fail(res, 400, 'roomId, uploadId, key는 필수입니다', 'INVALID_REQUEST');
        return null;
    }
    if (!keyBelongsToRoom(roomId, key)) {
        fail(res, 403, '이 룸의 업로드가 아닙니다', 'UPLOAD_FORBIDDEN');
        return null;
    }
    const existing = getRecord(uploadId);
    if (existing) {
        if (existing.roomId !== roomId || existing.key !== key || !!existing.locked !== variant.locked) {
            fail(res, 403, '이 룸의 업로드가 아닙니다', 'UPLOAD_FORBIDDEN');
            return null;
        }
        return { record: existing, roomId, uploadId, key };
    }
    if (size === undefined || size === null) {
        if (opts.requireSize) {
            fail(res, 404, '업로드 정보를 찾을 수 없습니다. size를 함께 보내 복구하세요', 'UPLOAD_NOT_FOUND');
            return null;
        }
        return { record: null, roomId, uploadId, key };
    }
    if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > maxStoredSize(variant)) {
        fail(res, 400, 'size가 올바르지 않습니다', 'INVALID_SIZE');
        return null;
    }
    const recovered: MultipartRecord = {
        roomId,
        key,
        size,
        partSize: variant.partSize,
        partCount: computePartCount(size, variant.partSize),
        ipKey: quotaKeyFromRequest(req),
        createdAt: Date.now(),
        recovered: true,
        ...(variant.locked ? { locked: true } : {}),
    };
    putRecord(uploadId, recovered);
    return { record: recovered, roomId, uploadId, key };
}

export function registerMultipartRoutes(
    app: Express,
    auth: RequestHandler,
    resolveUploader?: (roomId: unknown, socketId: unknown) => Sender | undefined,
    variant: MultipartVariant = NORMAL_MULTIPART,
    /** 폴더 공유 입력 검증. 일반은 ip 방 path형, 잠금은 prv 방 ep형만 허용 */
    resolveFolders?: (req: Request, res: Response, roomId: unknown, raws: unknown[], locked?: boolean) => { ok: true; folders: Array<FolderInput | undefined> } | { ok: false }
): void {
    const base = variant.basePath;
    /** 잠금 변형은 잠금 버킷이 설정된 경우에만 동작한다 */
    const enabled: RequestHandler = (_req, res, next) => {
        if (variant.locked && !getR2Service().isLockedEnabled()) {
            fail(res, 503, '비밀번호 잠금을 사용할 수 없습니다', 'LOCKED_DISABLED');
            return;
        }
        next();
    };

    /** 멀티파트 시작 */
    app.post(`${base}/create`, enabled, ...(variant.locked ? [] : [rejectPrivateRoom]), auth, async (req, res) => {
        let reservedKey: string | null = null;
        let reservedBytes = 0;
        try {
            const { roomId, fileName, contentType, size: declared } = req.body ?? {};
            if (!isNonEmptyString(roomId) || (!variant.locked && (!isNonEmptyString(fileName) || !isNonEmptyString(contentType)))) {
                fail(res, 400, variant.locked ? 'roomId는 필수입니다' : 'roomId, fileName, contentType은 필수입니다', 'INVALID_REQUEST');
                return;
            }
            if (typeof declared !== 'number' || !Number.isInteger(declared) || declared <= 0) {
                fail(res, 400, 'size는 1 이상의 정수(바이트)여야 합니다', 'INVALID_SIZE');
                return;
            }
            if (declared > getMaxFileSizeBytes()) {
                fail(res, 413, `파일 크기는 ${getMaxFileSizeBytes() / 1024 / 1024}MB를 초과할 수 없습니다`, 'FILE_TOO_LARGE');
                return;
            }
            let folder: FolderInput | undefined;
            if (resolveFolders) {
                const folderCheck = resolveFolders(req, res, roomId, [req.body?.folder], !!variant.locked);
                if (!folderCheck.ok) return;
                folder = folderCheck.folders[0];
            }
            // 잠금 업로드: 선언 크기는 평문, 저장·파트·한도 계산은 암호문 크기로 한다
            const lockMeta = variant.locked ? normalizeLockMeta(req.body?.lock, declared) : null;
            if (variant.locked && !lockMeta) {
                fail(res, 400, '잠금 정보가 올바르지 않습니다', 'INVALID_LOCK');
                return;
            }
            const size = variant.locked ? ctSizeOf(declared) : declared;
            const partCount = computePartCount(size, variant.partSize);
            if (partCount > MAX_PART_COUNT) {
                fail(res, 413, '파트 수 상한을 초과합니다', 'FILE_TOO_LARGE');
                return;
            }

            const r2 = getR2Service();
            const current = await r2.getRoomTotalSize(roomId);
            const roomFailure = checkRoomSize(current + reservedBytesForRoom(roomId), size);
            if (roomFailure) {
                res.status(roomFailure.status).json({ error: roomFailure.error, code: roomFailure.code });
                return;
            }

            const ipKey = quotaKeyFromRequest(req);
            const quota = reserveDailyQuota(ipKey, size);
            if (!quota.ok) {
                res.status(429).json(dailyQuotaFailureBody(quota.remaining));
                return;
            }
            reservedKey = ipKey;
            reservedBytes = size;

            const lockId = variant.locked ? randomBytes(16).toString('hex') : null;
            const { uploadId, key } = lockId && lockMeta
                ? await r2.createLockedMultipartUpload(roomId, lockId, lockMeta)
                : await r2.createMultipartUpload(roomId, fileName, contentType, { size: declared, overwrite: req.body?.overwrite === true });
            putRecord(uploadId, {
                roomId,
                key,
                size,
                partSize: variant.partSize,
                partCount,
                ipKey,
                createdAt: Date.now(),
                ...(variant.locked ? { locked: true, pt: declared } : {}),
            });
            reservedKey = null;

            const uploader = resolveUploader?.(roomId, req.body?.socketId);
            if (uploader && key.startsWith(`${roomId}/`)) recordUploader(roomId, key.slice(roomId.length + 1), uploader);
            if (key.startsWith(`${roomId}/`)) recordContentHash(roomId, key.slice(roomId.length + 1), req.body?.h);
            if (folder && key.startsWith(`${roomId}/`)) recordFolderFile(roomId, key.slice(roomId.length + 1), folder);

            res.json({
                uploadId,
                key,
                partSize: variant.partSize,
                partCount,
                ...(lockId ? { id: lockId, ctSize: size } : {}),
            });
        } catch (error) {
            if (reservedKey) releaseDailyQuota(reservedKey, reservedBytes);
            logger.error('[API] 멀티파트 시작 오류:', error);
            res.status(500).json({ error: '멀티파트 업로드 시작 실패' });
        }
    });

    /** 파트별 presigned URL 발급 */
    app.post(`${base}/sign`, enabled, auth, async (req: Request, res: Response) => {
        try {
            const ctx = resolveRecord(req, res, { requireSize: true }, variant);
            if (!ctx || !ctx.record) return;
            const { record } = ctx;
            const { partNumbers } = req.body ?? {};
            if (
                !Array.isArray(partNumbers) ||
                partNumbers.length === 0 ||
                partNumbers.length > MAX_SIGN_PARTS ||
                new Set(partNumbers).size !== partNumbers.length ||
                partNumbers.some((n: unknown) => typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > record.partCount)
            ) {
                fail(res, 400, `partNumbers는 1~${record.partCount} 범위의 정수 최대 ${MAX_SIGN_PARTS}개여야 합니다`, 'INVALID_PART_NUMBERS');
                return;
            }
            const r2 = getR2Service();
            const urls = await Promise.all(
                (partNumbers as number[]).map(async (partNumber) => ({
                    partNumber,
                    url: await r2.signUploadPart(
                        ctx.key,
                        ctx.uploadId,
                        partNumber,
                        partLength(record.size, record.partSize, partNumber),
                        SIGN_EXPIRES_SEC,
                        ...bucketArg(variant)
                    ),
                }))
            );
            res.json({ urls, expiresIn: SIGN_EXPIRES_SEC });
        } catch (error) {
            logger.error('[API] 파트 서명 오류:', error);
            res.status(500).json({ error: '파트 URL 생성 실패' });
        }
    });

    /** 이어올리기용 완료 파트 조회 */
    app.post(`${base}/parts`, enabled, auth, async (req: Request, res: Response) => {
        try {
            const ctx = resolveRecord(req, res, { requireSize: false }, variant);
            if (!ctx) return;
            const parts = await getR2Service().listParts(ctx.key, ctx.uploadId, ...bucketArg(variant));
            res.json({
                parts,
                ...(ctx.record ? { partSize: ctx.record.partSize, partCount: ctx.record.partCount, size: ctx.record.size } : {}),
            });
        } catch (error) {
            if (isNoSuchUpload(error)) {
                fail(res, 404, '업로드 정보를 찾을 수 없습니다', 'UPLOAD_NOT_FOUND');
                return;
            }
            logger.error('[API] 파트 조회 오류:', error);
            res.status(500).json({ error: '파트 조회 실패' });
        }
    });

    /** 멀티파트 완료 */
    app.post(`${base}/complete`, enabled, auth, async (req: Request, res: Response) => {
        try {
            const ctx = resolveRecord(req, res, { requireSize: false }, variant);
            if (!ctx) return;
            const { record, roomId, uploadId, key } = ctx;
            const { parts, size: declared } = req.body ?? {};

            const validParts =
                Array.isArray(parts) &&
                parts.length > 0 &&
                parts.length <= MAX_PART_COUNT &&
                parts.every(
                    (p: { PartNumber?: unknown; ETag?: unknown }) =>
                        typeof p?.PartNumber === 'number' &&
                        Number.isInteger(p.PartNumber) &&
                        p.PartNumber >= 1 &&
                        typeof p.ETag === 'string' &&
                        p.ETag.length > 0
                );
            if (!validParts) {
                fail(res, 400, 'parts([{PartNumber, ETag}])가 필요합니다', 'INVALID_PARTS');
                return;
            }
            const sorted = [...(parts as Array<{ PartNumber: number; ETag: string }>)].sort((a, b) => a.PartNumber - b.PartNumber);
            if (sorted.some((p, i) => i > 0 && p.PartNumber === sorted[i - 1].PartNumber)) {
                fail(res, 400, '중복된 PartNumber가 있습니다', 'INVALID_PARTS');
                return;
            }
            if (record && sorted.length !== record.partCount) {
                fail(res, 400, `파트 수가 맞지 않습니다 (필요 ${record.partCount}개)`, 'INVALID_PARTS');
                return;
            }

            const r2 = getR2Service();
            const bucket = bucketArg(variant);
            try {
                await r2.completeMultipartUpload(key, uploadId, sorted, ...bucket);
            } catch (error) {
                if (isNoSuchUpload(error)) {
                    fail(res, 404, '업로드 정보를 찾을 수 없습니다', 'UPLOAD_NOT_FOUND');
                    return;
                }
                if (isClientPartError(error)) {
                    logger.warn(`[API] 멀티파트 완료 거절(클라이언트 입력): ${maskKey(key)} (${(error as { name?: string })?.name})`);
                    fail(res, 400, '업로드한 파트 정보가 올바르지 않습니다', 'INVALID_PARTS');
                    return;
                }
                throw error;
            }

            const actual = await r2.getObjectSize(key, ...bucket);
            const expected = record?.size ?? (typeof declared === 'number' ? declared : undefined);
            const tooBig = actual !== null && actual > maxStoredSize(variant);
            const mismatch = actual === null || tooBig || (expected !== undefined && actual !== expected);
            if (mismatch) {
                await r2.deleteObjectKey(key, ...bucket).catch((e) => logger.error('[API] 불일치 객체 삭제 실패:', e));
                if (record && !record.recovered) releaseDailyQuota(record.ipKey, record.size);
                deleteRecord(uploadId);
                logger.warn(`[API] 멀티파트 크기 불일치 → 삭제: ${maskKey(key)} (expected=${expected}, actual=${actual})`);
                fail(res, 422, '업로드된 파일 크기가 선언한 크기와 다릅니다', 'SIZE_MISMATCH');
                return;
            }

            deleteRecord(uploadId);
            const fileName = key.slice(roomId.length + 1);
            logger.info(`[API] 멀티파트 완료: ${maskKey(key)} (${actual} bytes${variant.locked ? ', 잠금' : ''})`);
            if (variant.locked) {
                // 평문 크기: 레코드가 있으면 선언값, 복구된 경우 암호문 크기에서 역산
                res.json({ success: true, id: fileName, locked: true, size: record?.pt ?? ptSizeOf(actual!), ctSize: actual });
                return;
            }
            res.json({ success: true, fileName, fileUrl: r2.getFileUrl(roomId, fileName), size: actual });
        } catch (error) {
            logger.error('[API] 멀티파트 완료 오류:', error);
            res.status(500).json({ error: '멀티파트 업로드 완료 실패' });
        }
    });

    /**
     * 파트 프록시 업로드. 일부 학교 망이 *.r2.cloudflarestorage.com(SNI)을 막아 presigned PUT이 실패할 때,
     * 같은 도메인을 거쳐 R2에 파트를 쓴다. 인증·룸 검증·크기 검증은 presign 경로와 같은 레코드(create가 용량·일일 한도를 예약)를 쓴다.
     * 본문은 octet-stream(Content-Length 필수, 파트 길이와 정확히 일치), 파라미터는 쿼리: roomId, uploadId, key, partNumber, size(레코드 복구용).
     * 파트 하나는 MULTIPART_PART_SIZE(64MiB) 이하라 Cloudflare 프록시 본문 한도(100MB)를 넘지 않는다.
     */
    const partAuth = requireRoomToken((req) => req.query?.roomId);
    app.put(`${base}/part`, enabled, (req: Request, res: Response, next) => {
        const q = req.query ?? {};
        const sizeNum = q.size === undefined ? undefined : Number(q.size);
        req.body = {
            roomId: q.roomId,
            uploadId: q.uploadId,
            key: q.key,
            ...(sizeNum !== undefined ? { size: sizeNum } : {}),
        };
        if (!variant.locked && hasPrivateRoomPrefix(q.roomId)) {
            res.status(400).json({ error: '1:1 방에는 잠금 업로드만 사용할 수 있습니다', code: 'PRIVATE_ROOM_LOCKED_ONLY' });
            return;
        }
        next();
    }, partAuth, async (req: Request, res: Response) => {
        let counted: string | null = null;
        let cleanup: (() => void) | undefined;
        let received = 0;
        let expectedBytes = 0;
        try {
            const ctx = resolveRecord(req, res, { requireSize: true }, variant);
            if (!ctx || !ctx.record) return;
            const { record } = ctx;
            const partNumber = Number(req.query.partNumber);
            if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > record.partCount) {
                fail(res, 400, `partNumber는 1~${record.partCount} 범위의 정수여야 합니다`, 'INVALID_PART_NUMBERS');
                return;
            }
            const expected = partLength(record.size, record.partSize, partNumber);
            expectedBytes = expected;
            const header = req.headers['content-length'];
            const declared = typeof header === 'string' && /^\d+$/.test(header) ? Number(header) : NaN;
            if (!Number.isFinite(declared) || req.headers['transfer-encoding']) {
                fail(res, 411, 'Content-Length가 필요합니다', 'LENGTH_REQUIRED');
                return;
            }
            if (declared !== expected) {
                fail(res, 400, `파트 크기가 맞지 않습니다 (필요 ${expected} bytes)`, 'INVALID_PART_SIZE');
                return;
            }
            const ip = record.ipKey;
            const perIp = proxyInFlightByIp.get(ip) ?? 0;
            if (proxyInFlight >= PROXY_PART_MAX_CONCURRENT || perIp >= PROXY_PART_MAX_CONCURRENT_PER_IP) {
                res.setHeader('Retry-After', '2');
                fail(res, 429, '업로드가 몰렸습니다. 잠시 뒤 다시 시도합니다', 'PROXY_BUSY');
                return;
            }
            proxyInFlight++;
            proxyInFlightByIp.set(ip, perIp + 1);
            counted = ip;

            // 받은 바이트가 선언 길이를 넘으면 끊는다 (Node가 이미 Content-Length로 제한하지만 방어적으로 한 번 더)
            // req에 'data' 리스너를 직접 달면 SDK가 읽기 전에 흘러가 버리므로 Transform으로 세면서 넘긴다
            const counter = new Transform({
                transform(chunk: Buffer, _enc, cb) {
                    received += chunk.length;
                    if (received > expected) { cb(new Error('파트 본문이 선언 길이를 초과했습니다')); return; }
                    cb(null, chunk);
                },
            });
            // 에러는 uploadPartStream의 reject(→ catch)로 전달된다. 리스너가 없으면 uncaughtException이 되므로 항상 하나 둔다
            counter.on('error', () => {});
            // 느린 연결이 프록시 슬롯을 오래 붙잡지 못하게: 데이터가 PROXY_PART_IDLE_MS 동안 안 오면 끊는다
            let idle: NodeJS.Timeout | undefined;
            const stop = (e: Error) => { if (!counter.destroyed) counter.destroy(e); if (!req.destroyed) req.destroy(); };
            const kick = () => {
                if (idle) clearTimeout(idle);
                idle = setTimeout(() => stop(new Error('파트 본문 수신이 멈췄습니다')), proxyPartIdleMs());
            };
            cleanup = () => { if (idle) clearTimeout(idle); idle = undefined; req.off('data', kick); };
            kick();
            req.on('data', kick);
            // 클라이언트가 중간에 끊으면(에러 없이 close) 업로드도 멈춘다
            req.on('close', () => { cleanup?.(); if (!req.complete) stop(new Error('클라이언트 연결 종료')); });
            pipeline(req, counter, () => { /* 에러는 counter 'error' → uploadPartStream reject로 처리 */ });
            const etag = await getR2Service().uploadPartStream(ctx.key, ctx.uploadId, partNumber, counter, expected, ...bucketArg(variant));
            res.json({ etag, partNumber });
        } catch (error) {
            if (isNoSuchUpload(error)) {
                if (!res.headersSent) fail(res, 404, '업로드 정보를 찾을 수 없습니다', 'UPLOAD_NOT_FOUND');
                return;
            }
            logger.error(`[API] 파트 프록시 업로드 오류 (받음 ${received}/${expectedBytes} bytes):`, error);
            if (!res.headersSent) res.status(502).json({ error: '파트 업로드 실패', code: 'PROXY_PART_FAILED' });
            // 본문을 다 못 받았으면 응답을 보낸 뒤 연결을 정리한다
            if (!req.complete) res.once('finish', () => { if (!req.destroyed) req.destroy(); });
        } finally {
            cleanup?.();
            if (counted !== null) {
                proxyInFlight--;
                const left = (proxyInFlightByIp.get(counted) ?? 1) - 1;
                if (left <= 0) proxyInFlightByIp.delete(counted); else proxyInFlightByIp.set(counted, left);
            }
        }
    });

    /** 멀티파트 중단. 일일 한도는 실제로 올라간 파트 바이트만 남기고 나머지를 돌려준다 */
    app.post(`${base}/abort`, enabled, auth, async (req: Request, res: Response) => {
        try {
            const ctx = resolveRecord(req, res, { requireSize: false }, variant);
            if (!ctx) return;
            const { record, uploadId, key } = ctx;
            const r2 = getR2Service();
            const bucket = bucketArg(variant);

            let uploaded = 0;
            try {
                uploaded = (await r2.listParts(key, uploadId, ...bucket)).reduce((sum, p) => sum + p.Size, 0);
            } catch {
                uploaded = record?.size ?? 0; // 조회 실패 시 보수적으로 환급하지 않는다
            }
            try {
                await r2.abortMultipartUpload(key, uploadId, ...bucket);
            } catch (error) {
                if (!isNoSuchUpload(error)) throw error;
            }
            if (record && !record.recovered) {
                releaseDailyQuota(record.ipKey, Math.max(0, record.size - uploaded));
            }
            deleteRecord(uploadId);
            res.json({ success: true });
        } catch (error) {
            logger.error('[API] 멀티파트 중단 오류:', error);
            res.status(500).json({ error: '멀티파트 업로드 중단 실패' });
        }
    });
}
