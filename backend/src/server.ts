import { createServer } from 'http';
import { Server } from 'socket.io';
import express, { Request, Response } from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import { RoomManager, SHARED_ROOM_ID } from './managers/RoomManager';
import { hasPrivateRoomPrefix } from './utils/privateRoom';
import { setupSocketHandlers } from './handlers/socketHandlers';
import { ExtendedSocket, ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData } from './types';
import logger from './utils/logger';
import requestLogger from './middleware/requestLogger';
import { createApiRateLimiter } from './middleware/apiRateLimit';
import { getCachedFileList, setCachedFileList, invalidateFileList } from './utils/listCache';
import errorHandler from './middleware/errorHandler';
import { securityMonitor } from './services/securityAlert';
import { getR2Service } from './services/r2Service';
import { decodeUploadName } from './utils/uploadName';
import { checkFileSize, checkRoomSize, SizeCheckFailure } from './utils/uploadLimits';
import { registerQuickSendRoutes } from './routes/quickSend';
import { requireRoomToken } from './middleware/roomAuth';
import { registerMultipartRoutes, LOCKED_MULTIPART, NORMAL_MULTIPART } from './routes/multipart';
import { rejectPrivateRoom } from './middleware/rejectPrivateRoom';
import { registerLockedRoutes } from './routes/locked';
import { registerTextRoutes } from './routes/texts';
import { registerPushRoutes } from './routes/push';
import { getPushStore, r2PushPersistence } from './services/pushStore';
import { isPushEnabled } from './services/pushNotifier';
import { getTextQueue, isIpTextRoom } from './utils/textQueue';
import { r2TextQueueStore } from './services/textQueueStore';
import { reservedBytesForRoom } from './utils/multipartStore';
import { parseFolderInput, recordFolderFile, getFolderOf, removeFolderFile, clearRoomFolders, FolderInput } from './utils/folderStore';
import { extractClientIp, deriveIpRoomId } from './utils/clientIp';
import { allowSocketRequest, isAllowedOrigin } from './utils/allowedOrigin';
import { recordContentHash, getContentHash, deleteContentHash, deleteContentHashesForRoom } from './utils/contentHashStore';
import { recordUploader, getUploader, deleteUploader, deleteUploadersForRoom, toSender, Sender } from './utils/uploaderStore';
import { quotaKeyFromRequest, reserveDailyQuota, releaseDailyQuota, dailyQuotaFailureBody } from './utils/dailyQuota';
import { maskKey, maskRoomId } from './utils/logRedact';

// === Multer 설정 (직접 업로드용) ===

// 직접 업로드 임계값 (1MB)
const DIRECT_UPLOAD_MAX_SIZE = 1 * 1024 * 1024;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: DIRECT_UPLOAD_MAX_SIZE,
    },
});

// === 환경 설정 ===

dotenv.config();
const PORT = process.env.PORT || 3001;

// === Express & HTTP 서버 초기화 ===

const app = express();

// JSON 파싱 미들웨어
app.use(express.json());

// CORS 설정
app.use((_req, res, next) => {
    const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
        'http://localhost:3000',
        'http://localhost:5173',
    ];
    const origin = _req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    // X-Room-Token: 룸 토큰 인증 헤더 (middleware/roomAuth.ts)
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Room-Token');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    // preflight 결과를 브라우저가 캐시하게 해 업로드마다 OPTIONS 왕복이 반복되지 않도록 한다 (Chrome 상한 2시간)
    res.setHeader('Access-Control-Max-Age', '7200');
    if (_req.method === 'OPTIONS') {
        res.sendStatus(200);
        return;
    }
    next();
});

// API 응답은 캐시하지 않는다. 다운로드 주소(10분짜리 서명 URL)가 .jpg/.pdf/.bin처럼 끝나면
// Cloudflare가 정적 파일로 보고 4시간 캐시해, 10분 뒤부터 같은 파일 받기가 만료 주소로 실패했다
app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});

// 공통 IP별 요청 제한 (넉넉한 토큰 버킷)
app.use('/api', createApiRateLimiter().middleware);

// 공격 의심 요청 감지 (운영자 폰 알림). 응답이 끝난 뒤 세기만 한다
app.use('/api', securityMonitor());

// 요청 로깅 미들웨어
app.use(requestLogger);

const httpServer = createServer(app);
// 프록시 파트 업로드(최대 64MiB)가 느린 망에서도 끝나도록 요청 수신 제한을 5분(기본)에서 15분으로 늘린다
httpServer.requestTimeout = 15 * 60 * 1000;

// === Socket.IO 서버 초기화 ===

const io = new Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>(httpServer, {
    cors: {
        origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
        methods: ['GET', 'POST'],
        credentials: true,
    },
    // cors 는 웹소켓을 막지 못한다. 외부 사이트의 접속은 여기서 거절한다
    allowRequest: allowSocketRequest,
    // 연결 타임아웃 설정
    pingTimeout: 15000,      // 15초 (끊긴 소켓 최대 약 25초 내 감지)
    pingInterval: 10000,     // 10초
    connectTimeout: 45000,   // 45초

    // 연결 상태 복구 (프로덕션 기능)
    connectionStateRecovery: {
        maxDisconnectionDuration: 2 * 60 * 1000,  // 2분간 상태 보존
        skipMiddlewares: true                       // 재연결 시 미들웨어 스킵
    },
});

// === 룸 관리자 & 이벤트 핸들러 설정 ===

const gracePeriodSec = parseInt(process.env.ROOM_GRACE_PERIOD_SEC || '600', 10);
const roomManager = new RoomManager(undefined, gracePeriodSec * 1000);
setupSocketHandlers(io, roomManager);

// === API 엔드포인트 ===

/** 헬스체크: 서버 상태 및 통계 */
app.get('/health', (_req, res) => {
    res.json({
        status: 'ok',
        features: ['folder-share', 'folder-share-private', 'content-hash'],
        timestamp: new Date().toISOString(),
        totalRooms: roomManager.getTotalRooms(),
        totalUsers: roomManager.getConnectedUserCount()
    });
});

/** 통계 조회: 룸 및 사용자 정보 */
app.get('/stats', (_req, res) => {
    res.json({
        totalRooms: roomManager.getTotalRooms(),
        totalUsers: roomManager.getConnectedUserCount(),
        timestamp: new Date().toISOString()
    });
});

// === R2 Storage API 엔드포인트 ===

// 룸 토큰 요구: 소켓으로 그 룸에 등록된 클라이언트만 조회·업로드·삭제 가능.
// 다운로드 URL 발급(download-url(s))은 공유 링크 수신자가 써야 하므로 열어 둔다
// (파일명을 정확히 알아야 하므로 공개 URL과 같은 수준의 권한).
const roomIdFromParams = requireRoomToken((req) => req.params.roomId);
const roomIdFromBody = requireRoomToken((req) => req.body?.roomId);

/**
 * 요청 본문의 socketId로 업로더를 찾는다. 그 룸에 실제로 입장해 있는 소켓만 인정하므로
 * 임의의 값을 보내도 다른 룸의 기기로 위장할 수 없다.
 */
const resolveUploader = (roomId: unknown, socketId: unknown): Sender | undefined => {
    if (typeof roomId !== 'string' || typeof socketId !== 'string') return undefined;
    const device = roomManager.getUser(roomId, socketId);
    return device ? toSender(device) : undefined;
};

/**
 * 업로드 요청의 folder 항목을 검증한다. 폴더 공유는 ip 방(같은 공인 IP 방)에서만 허용한다.
 * 잘못되면 응답을 보내고 false, 정상이면 true (folders[i]는 입력 raw[i]의 검증 결과, 없으면 undefined)
 */
const resolveFolders = (req: Request, res: Response, roomId: unknown, raws: unknown[], locked = false): { ok: true; folders: Array<FolderInput | undefined> } | { ok: false } => {
    const folders: Array<FolderInput | undefined> = [];
    for (const raw of raws) {
        const parsed = parseFolderInput(raw);
        if (!parsed.ok) {
            res.status(400).json({ error: '폴더 정보가 올바르지 않습니다', code: 'INVALID_FOLDER' });
            return { ok: false };
        }
        folders.push(parsed.folder);
    }
    const given = folders.filter((f): f is FolderInput => !!f);
    if (given.length > 0) {
        const encCount = given.filter((f) => f.ep !== undefined).length;
        // path형은 ip 방만, ep형(암호화 경로)은 방 권한을 통과한 잠금 업로드의 prv 방만. 섞이면 거부
        const ok = encCount === 0
            ? !locked && isIpRoomRequest(req, roomId)
            : encCount === given.length && locked && typeof roomId === 'string' && hasPrivateRoomPrefix(roomId);
        if (!ok) {
            res.status(400).json({ error: '이 방에서는 폴더 공유를 사용할 수 없습니다', code: 'FOLDER_SCOPE' });
            return { ok: false };
        }
    }
    return { ok: true, folders };
};

/** roomId가 요청 소켓(socketId) 또는 요청 IP의 ip 방인지. global·prv- 방과 임의의 방 ID는 거부 */
const isIpRoomRequest = (req: Request, roomId: unknown): boolean => {
    if (typeof roomId !== 'string' || roomId === SHARED_ROOM_ID || hasPrivateRoomPrefix(roomId)) return false;
    const socketId = req.body?.socketId;
    if (typeof socketId === 'string') {
        const sock = io.sockets.sockets.get(socketId) as ExtendedSocket | undefined;
        return !!sock && sock.ipRoomId === roomId && sock.rooms.has(roomId);
    }
    const ip = extractClientIp({ headers: req.headers, address: req.socket.remoteAddress });
    return !!ip && deriveIpRoomId(ip, process.env.ROOM_ID_SECRET || 'dev-insecure-secret') === roomId;
};

// 멀티파트(조각) 업로드: 100MB 초과 ~ 파일당 한도까지
registerMultipartRoutes(app, roomIdFromBody, resolveUploader, NORMAL_MULTIPART, resolveFolders);

// 비밀번호 잠금 업로드(비공개 버킷) + 해제/삭제. R2_LOCKED_BUCKET_NAME이 없으면 503
registerMultipartRoutes(app, roomIdFromBody, resolveUploader, LOCKED_MULTIPART, resolveFolders);
registerLockedRoutes(app, roomIdFromBody);

// 빠른 보내기(iOS 단축어): 룸 토큰 없이 요청 IP의 같은 네트워크 방으로만 보낸다
registerQuickSendRoutes(app, {
    io,
    getR2Service,
    countUsers: (roomId) => roomManager.getRoomUsers(roomId).length,
});

// 도착 알림(Web Push) 구독. VAPID 키가 없으면 GET /api/push/key가 404이고 나머지도 꺼진 상태로 동작한다
registerPushRoutes(app);

// 텍스트 대기열(10분 보관): 목록·풀기·삭제. 보관은 소켓 publish에서 한다
registerTextRoutes(app, roomIdFromParams, roomIdFromBody);

/**
 * presign 요청 파일들의 크기를 검증한다 (파일당 한도 + 룸 총량 한도).
 * size를 보내지 않는 구버전 프론트는 호환을 위해 허용하되 경고 로그를 남긴다
 * (이 경우 서명에 크기가 묶이지 않는다). 통과하면 null을 반환한다.
 */
async function validateUploadSizes(roomId: string, sizes: unknown[]): Promise<SizeCheckFailure | null> {
    let requested = 0;
    let hasLegacy = false;
    for (const size of sizes) {
        const result = checkFileSize(size, { singlePut: true });
        if (result === 'legacy') {
            hasLegacy = true;
        } else if (result) {
            return result;
        } else {
            requested += size as number;
        }
    }
    if (hasLegacy) {
        logger.warn(`[API] size 없이 presign 요청 (구버전 클라이언트, 크기 미강제): ${maskRoomId(roomId)}`);
    }
    if (requested === 0) return null;

    const current = await getR2Service().getRoomTotalSize(roomId);
    return checkRoomSize(current + reservedBytesForRoom(roomId), requested);
}

/** 크기 검증 실패 응답 (code 포함) */
const sendSizeFailure = (res: express.Response, failure: SizeCheckFailure): void => {
    res.status(failure.status).json({ error: failure.error, ...(failure.code ? { code: failure.code } : {}) });
};

/** 단일/배치 presign의 선언 크기 합계를 일일 한도에 예약한다. 실패 시 429를 보내고 null */
const reserveQuotaOrReject = (req: express.Request, res: express.Response, sizes: unknown[]): { key: string; bytes: number } | null => {
    const bytes = sizes.reduce<number>((sum, s) => sum + (typeof s === 'number' ? s : 0), 0);
    const key = quotaKeyFromRequest(req);
    if (bytes === 0) return { key, bytes: 0 };
    const quota = reserveDailyQuota(key, bytes);
    if (!quota.ok) {
        res.status(429).json(dailyQuotaFailureBody(quota.remaining));
        return null;
    }
    return { key, bytes };
};

/** 업로드용 Presigned URL 생성 */
app.post('/api/r2/presigned-url', rejectPrivateRoom, roomIdFromBody, async (req, res) => {
    let quotaHold: { key: string; bytes: number } | null = null;
    try {
        const { roomId, fileName, contentType, size } = req.body;

        if (!roomId || !fileName || !contentType) {
            res.status(400).json({ error: 'roomId, fileName, contentType은 필수입니다' });
            return;
        }

        const folderCheck = resolveFolders(req, res, roomId, [req.body.folder]);
        if (!folderCheck.ok) return;

        const sizeFailure = await validateUploadSizes(roomId, [size]);
        if (sizeFailure) {
            sendSizeFailure(res, sizeFailure);
            return;
        }

        quotaHold = reserveQuotaOrReject(req, res, [size]);
        if (!quotaHold) return;

        const r2Service = getR2Service();
        const [generatedFileName] = await r2Service.reserveFileNames(roomId, [{ fileName, size, overwrite: req.body.overwrite }]);

        const result = await r2Service.getUploadPresignedUrl(roomId, generatedFileName, contentType, undefined, size ?? undefined);

        const uploader = resolveUploader(roomId, req.body.socketId);
        if (uploader) recordUploader(roomId, result.fileName, uploader);
        recordContentHash(roomId, result.fileName, req.body.h);
        if (folderCheck.folders[0]) recordFolderFile(roomId, result.fileName, folderCheck.folders[0]);

        res.json(result);
    } catch (error) {
        if (quotaHold) releaseDailyQuota(quotaHold.key, quotaHold.bytes);
        logger.error('[API] Presigned URL 생성 오류:', error);
        res.status(500).json({ error: 'Presigned URL 생성 실패' });
    }
});

/** 배치 presign 최대 파일 수 */
const MAX_PRESIGN_BATCH = 50;
/** 배치 다운로드 URL 최대 파일 수 */
const MAX_DOWNLOAD_BATCH = 100;

/** 업로드용 Presigned URL 배치 생성 (여러 파일 = 1왕복, 이미지는 썸네일 URL 동봉) */
app.post('/api/r2/presigned-urls', rejectPrivateRoom, roomIdFromBody, async (req, res) => {
    let quotaHold: { key: string; bytes: number } | null = null;
    try {
        const { roomId, files } = req.body ?? {};

        if (!roomId || !Array.isArray(files) || files.length === 0) {
            res.status(400).json({ error: 'roomId와 files(1개 이상)는 필수입니다' });
            return;
        }

        if (files.length > MAX_PRESIGN_BATCH) {
            res.status(400).json({ error: `files는 최대 ${MAX_PRESIGN_BATCH}개까지 가능합니다` });
            return;
        }

        const invalid = files.some(
            (f: unknown) =>
                !f || typeof f !== 'object' ||
                typeof (f as { fileName?: unknown }).fileName !== 'string' ||
                typeof (f as { contentType?: unknown }).contentType !== 'string'
        );
        if (invalid) {
            res.status(400).json({ error: '각 파일에는 fileName과 contentType이 필요합니다' });
            return;
        }

        // 파일별 folder가 우선, 없으면 요청 공통 folder를 쓴다
        const folderCheck = resolveFolders(req, res, roomId, files.map((f: { folder?: unknown }) => f.folder ?? req.body.folder));
        if (!folderCheck.ok) return;

        const sizeFailure = await validateUploadSizes(
            roomId,
            files.map((f: { size?: unknown }) => f.size)
        );
        if (sizeFailure) {
            sendSizeFailure(res, sizeFailure);
            return;
        }

        quotaHold = reserveQuotaOrReject(req, res, files.map((f: { size?: unknown }) => f.size));
        if (!quotaHold) return;

        const r2Service = getR2Service();
        const targets = await r2Service.getUploadPresignedUrls(roomId, files);

        const uploader = resolveUploader(roomId, req.body.socketId);
        if (uploader) targets.forEach((t) => recordUploader(roomId, t.fileName, uploader));
        targets.forEach((t, i) => { recordContentHash(roomId, t.fileName, (files[i] as { h?: unknown })?.h); });
        targets.forEach((t, i) => { const fo = folderCheck.folders[i]; if (fo) recordFolderFile(roomId, t.fileName, fo); });

        logger.info(`[API] 배치 Presigned URL 생성: ${maskRoomId(roomId)}, ${targets.length}개`);

        res.json({ files: targets });
    } catch (error) {
        if (quotaHold) releaseDailyQuota(quotaHold.key, quotaHold.bytes);
        logger.error('[API] 배치 Presigned URL 생성 오류:', error);
        res.status(500).json({ error: 'Presigned URL 생성 실패' });
    }
});

const MAX_DOWNLOAD_FILE_NAME_LENGTH = 1024;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** 다운로드 URL 서명에 쓸 수 있는 파일명인지 (비어 있지 않고, 길이 상한 이내, 짝 없는 surrogate 없음) */
function isValidDownloadFileName(fileName: string): boolean {
    return fileName.length > 0
        && fileName.length <= MAX_DOWNLOAD_FILE_NAME_LENGTH
        && !LONE_SURROGATE.test(fileName);
}

/** 네이티브 다운로드용 Presigned URL (Content-Disposition: attachment 서명) */
app.get('/api/r2/download-url/:roomId/:fileName', async (req, res) => {
    try {
        const { roomId, fileName } = req.params;

        if (!isValidDownloadFileName(fileName)) {
            res.status(400).json({ error: '잘못된 파일명' });
            return;
        }

        const r2Service = getR2Service();
        const url = await r2Service.getDownloadPresignedUrl(roomId, fileName);

        res.json({ fileName, url });
    } catch (error) {
        logger.error('[API] 다운로드 URL 생성 오류:', error);
        res.status(500).json({ error: '다운로드 URL 생성 실패' });
    }
});

/** 네이티브 다운로드용 Presigned URL 배치 생성 */
app.post('/api/r2/download-urls', async (req, res) => {
    try {
        const { roomId, fileNames } = req.body ?? {};

        if (!roomId || !Array.isArray(fileNames) || fileNames.length === 0) {
            res.status(400).json({ error: 'roomId와 fileNames(1개 이상)는 필수입니다' });
            return;
        }

        if (fileNames.length > MAX_DOWNLOAD_BATCH || fileNames.some((n: unknown) => typeof n !== 'string')) {
            res.status(400).json({ error: `fileNames는 문자열 최대 ${MAX_DOWNLOAD_BATCH}개까지 가능합니다` });
            return;
        }

        if (!fileNames.every(isValidDownloadFileName)) {
            res.status(400).json({ error: '잘못된 파일명' });
            return;
        }

        const r2Service = getR2Service();
        const urls = await Promise.all(
            fileNames.map(async (fileName: string) => ({
                fileName,
                url: await r2Service.getDownloadPresignedUrl(roomId, fileName),
            }))
        );

        res.json({ urls });
    } catch (error) {
        logger.error('[API] 배치 다운로드 URL 생성 오류:', error);
        res.status(500).json({ error: '다운로드 URL 생성 실패' });
    }
});

/** 직접 업로드 (작은 파일용, 1MB 이하) */
app.post('/api/r2/upload', upload.single('file'), rejectPrivateRoom, roomIdFromBody, async (req, res) => {
    try {
        const { roomId } = req.body;
        const file = req.file;

        if (!roomId) {
            res.status(400).json({ error: 'roomId는 필수입니다' });
            return;
        }

        if (!file) {
            res.status(400).json({ error: '파일이 필요합니다' });
            return;
        }

        // multipart form에서는 folder가 JSON 문자열 필드다
        let rawFolder: unknown = req.body.folder;
        if (typeof rawFolder === 'string') {
            try { rawFolder = JSON.parse(rawFolder); } catch { rawFolder = '__invalid__'; }
        }
        const folderCheck = resolveFolders(req, res, roomId, [rawFolder]);
        if (!folderCheck.ok) return;

        const quota = reserveDailyQuota(quotaKeyFromRequest(req), file.size);
        if (!quota.ok) {
            res.status(429).json(dailyQuotaFailureBody(quota.remaining));
            return;
        }

        const r2Service = getR2Service();
        const [generatedFileName] = await r2Service.reserveFileNames(roomId, [{ fileName: decodeUploadName(file.originalname), size: file.size, overwrite: req.body.overwrite === 'true' }]);
        const result = await r2Service.uploadFile(
            roomId,
            generatedFileName,
            file.buffer,
            file.mimetype
        );

        const uploader = resolveUploader(roomId, req.body.socketId);
        if (uploader) recordUploader(roomId, result.fileName, uploader);
        recordContentHash(roomId, result.fileName, req.body.h);
        if (folderCheck.folders[0]) recordFolderFile(roomId, result.fileName, folderCheck.folders[0]);

        logger.info(`[API] 직접 업로드 성공: ${maskKey(`${roomId}/${generatedFileName}`)}`);

        res.json({
            success: true,
            fileName: result.fileName,
            fileUrl: result.fileUrl,
            size: file.size,
        });
    } catch (error) {
        logger.error('[API] 직접 업로드 오류:', error);
        const message = error instanceof Error ? error.message : '직접 업로드 실패';
        res.status(500).json({ error: message });
    }
});

/** 파일 목록 조회 */
app.get('/api/r2/files/:roomId', roomIdFromParams, async (req, res) => {
    try {
        const { roomId } = req.params;
        const limit = parseInt(req.query.limit as string) || 100;
        const continuationToken = req.query.continuationToken as string | undefined;

        const cacheKey = `${limit}|${continuationToken ?? ''}`;
        const cached = getCachedFileList(roomId, cacheKey);
        if (cached) {
            res.json(cached);
            return;
        }

        const r2Service = getR2Service();
        const result = await r2Service.loadFiles(roomId, { limit, continuationToken });

        // 잠긴 파일은 첫 페이지에 함께 준다 (url 없음, size는 평문 크기). 조회 실패는 일반 목록을 막지 않는다
        const locked = continuationToken
            ? []
            : await r2Service.listLockedFiles(roomId).catch((error) => {
                logger.error('[API] 잠긴 파일 목록 조회 오류:', error);
                return [];
            });
        const lockedEntries = locked.map((l) => ({ name: l.id, locked: true as const, size: l.size, lastModified: l.lastModified }));
        const merged = [...lockedEntries, ...result.files].sort((a, b) => b.lastModified.localeCompare(a.lastModified));

        // 업로더 기록이 있는 파일에만 uploader를 붙인다 (서버 재시작·24h 경과 시 생략)
        const body = {
            ...result,
            files: merged.map((f) => {
                const uploader = getUploader(roomId, f.name);
                const fo = getFolderOf(roomId, f.name);
                const h = getContentHash(roomId, f.name);
                const withUploader = { ...f, ...(uploader ? { uploader } : {}), ...(h ? { h } : {}) };
                if (!fo) return withUploader;
                // prv 방은 암호화된 경로(ep)·루트(er)만 있다
                const folder = fo.ep !== undefined
                    ? { id: fo.id, ep: fo.ep, ...(fo.er ? { er: fo.er } : {}), status: fo.status }
                    : { id: fo.id, path: fo.path, root: fo.root, status: fo.status };
                return { ...withUploader, folder };
            }),
        };
        setCachedFileList(roomId, cacheKey, body);
        res.json(body);
    } catch (error) {
        logger.error('[API] 파일 목록 조회 오류:', error);
        res.status(500).json({ error: '파일 목록 조회 실패' });
    }
});

/** 룸 총 용량 조회 */
app.get('/api/r2/size/:roomId', roomIdFromParams, async (req, res) => {
    try {
        const { roomId } = req.params;

        const r2Service = getR2Service();
        const totalSize = await r2Service.getRoomTotalSize(roomId);

        res.json({ totalSize });
    } catch (error) {
        logger.error('[API] 룸 용량 조회 오류:', error);
        res.status(500).json({ error: '룸 용량 조회 실패' });
    }
});

/** 파일 삭제 */
app.delete('/api/r2/files/:roomId/:fileName', roomIdFromParams, async (req, res) => {
    try {
        const { roomId, fileName } = req.params;

        const r2Service = getR2Service();
        await r2Service.deleteFile(roomId, fileName);
        deleteUploader(roomId, fileName);
        deleteContentHash(roomId, fileName);
        removeFolderFile(roomId, fileName);
        invalidateFileList(roomId);

        res.json({ success: true });
    } catch (error) {
        logger.error('[API] 파일 삭제 오류:', error);
        res.status(500).json({ error: '파일 삭제 실패' });
    }
});

/** 룸의 모든 파일 삭제 */
app.delete('/api/r2/files/:roomId', roomIdFromParams, async (req, res) => {
    try {
        const { roomId } = req.params;

        const r2Service = getR2Service();
        // 사용자가 누르는 초기화는 공개 파일만 지운다. 잠긴 파일은 비밀번호를 아는 사람만 지울 수 있다
        // (모든 기기가 나간 뒤의 룸 정리와 1일 수명 주기는 잠긴 파일도 지운다)
        const lockedIds = new Set((await r2Service.listLockedFiles(roomId).catch(() => [])).map((l) => l.id));
        const deletedCount = await r2Service.deleteAllFiles(roomId, { includeLocked: false });
        deleteUploadersForRoom(roomId, lockedIds);
        deleteContentHashesForRoom(roomId, lockedIds);
        clearRoomFolders(roomId, lockedIds);
        invalidateFileList(roomId);

        res.json({ success: true, deletedCount });
    } catch (error) {
        logger.error('[API] 전체 파일 삭제 오류:', error);
        res.status(500).json({ error: '전체 파일 삭제 실패' });
    }
});

// 전역 에러 핸들러 (모든 라우트 뒤에 등록)
app.use(errorHandler);

// === 서버 시작 ===

if (!process.env.ROOM_ID_SECRET) {
    logger.error('[보안] ROOM_ID_SECRET 미설정 — 안전하지 않은 기본 시크릿 사용 중. IP 격리 룸 ID가 추측 가능해집니다. 운영에서는 반드시 설정하세요.');
}

if (process.env.NODE_ENV !== 'test') {
    // 텍스트 대기열을 비공개 버킷에 따라 쓰고, 재시작 전 보관분(10분 이내)을 다시 불러온다
    const textQueue = getTextQueue();
    textQueue.setStore(r2TextQueueStore);
    textQueue.hydrate()
        .then((n) => {
            if (n > 0) logger.info(`[TextQueue] 보관 텍스트 ${n}개 복원`);
            // 복원된 같은 네트워크 방: 10분 안에 아무도 안 들어오면 파일과 함께 지운다
            textQueue.roomIds().filter(isIpTextRoom).forEach((id) => roomManager.scheduleEmptyRoomCleanup(id));
        })
        .catch((error) => logger.error('[TextQueue] 복원 실패:', error instanceof Error ? error.message : error));

    // 재시작 전 삭제 예약은 메모리에만 있어 사라진다. 파일이 남은 공개 범위 방에 다시 건다 (10분 안에 아무도 안 들어오면 삭제)
    getR2Service().listOpenRoomIds()
        .then((ids) => {
            ids.forEach((id) => roomManager.scheduleEmptyRoomCleanup(id));
            if (ids.length > 0) logger.info(`[Room] 파일이 남은 방 ${ids.length}개에 삭제 예약`);
        })
        .catch((error) => logger.error('[Room] 삭제 예약 복원 실패:', error instanceof Error ? error.message : error));

    // 도착 알림 구독: VAPID가 있을 때만 비공개 버킷에서 되살리고 정리·재기록 타이머를 돌린다
    if (isPushEnabled()) {
        const pushStore = getPushStore();
        pushStore.setPersistence(r2PushPersistence);
        pushStore.hydrate()
            .then((n) => { if (n > 0) logger.info(`[Push] 구독 ${n}개 복원`); })
            .catch((error) => logger.error('[Push] 복원 실패:', error instanceof Error ? error.message : 'error'));
        pushStore.start();
    }

    httpServer.listen(PORT, () => {
        logger.info(`서버 시작: 포트 ${PORT}`);
        logger.info(`환경: ${process.env.NODE_ENV || 'development'}`);
    });
}

// === Graceful Shutdown ===

const gracefulShutdown = (signal: string) => {
    logger.info(`${signal} 시그널 수신: 서버 종료 시작`);

    // 모든 룸 삭제 타이머 취소
    roomManager.cancelAllTimers();

    // Socket.IO 연결 종료
    io.close(() => {
        logger.info('Socket.IO 연결 종료 완료');
    });

    // HTTP 서버 종료
    httpServer.close(() => {
        logger.info('HTTP 서버 종료 완료');
        process.exit(0);
    });

    // 10초 후 강제 종료
    setTimeout(() => {
        logger.error('타임아웃으로 강제 종료');
        process.exit(1);
    }, 10000);
};

// 시그널 핸들러
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// 예외 처리
process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception:', error);
    gracefulShutdown('UNCAUGHT_EXCEPTION');
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection:', promise, 'reason:', reason);
});

// === 테스트용 Export ===

export { io, httpServer, roomManager };
