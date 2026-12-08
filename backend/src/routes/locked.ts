import type { Express, RequestHandler, Response } from 'express';
import { getR2Service } from '../services/r2Service';
import logger from '../utils/logger';
import { deleteUploader } from '../utils/uploaderStore';
import { deleteContentHash } from '../utils/contentHashStore';
import { quotaKeyFromRequest } from '../utils/dailyQuota';
import { LOCK_RECORD_SIZE, LOCK_VERSION, isLockId, isVerifier, isDeleteKey } from '../utils/lockFormat';
import { unlockRemaining } from '../utils/unlockLimiter';
import { removeFolderFile } from '../utils/folderStore';
import { checkVerifier, hashMatches } from '../utils/lockProof';
import { lockedProxyPath, verifyLockedProxySig } from '../utils/lockedProxyToken';

/** 다운로드 URL 유효 시간(초). 새어도 암호문뿐이지만 짧게 둔다 */
export const LOCKED_DOWNLOAD_EXPIRES_SEC = 60;

/** 키에 그대로 들어가므로 하위 경로(`/`)를 막는다 */
const isRoomId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9-]{1,100}$/.test(v);

/**
 * 프록시 받기 동시 처리 한도. R2가 막힌 망에서만 쓰이는 우회 경로라 넉넉하지 않게 둔다.
 * 느린 수신자가 슬롯을 붙잡지 못하게 PROXY_DOWNLOAD_IDLE_MS 동안 한 바이트도 못 보내면 끊는다.
 */
export const PROXY_DOWNLOAD_MAX_CONCURRENT = 16;
export const PROXY_DOWNLOAD_MAX_CONCURRENT_PER_IP = 4;
export const PROXY_DOWNLOAD_IDLE_MS = 60_000;
let downloadInFlight = 0;
const downloadInFlightByIp = new Map<string, number>();
export const resetProxyDownloadLimiter = (): void => { downloadInFlight = 0; downloadInFlightByIp.clear(); };

function fail(res: Response, status: number, error: string, code: string, extra: object = {}): void {
    res.status(status).json({ error, code, ...extra });
}

/**
 * 비밀번호 잠금 파일 라우트.
 * - meta/unlock은 룸 토큰 없이 연다: 공유 링크 수신자도 쓸 수 있어야 하고, 관문은 비밀번호(+시도 제한)다.
 * - 삭제는 룸 토큰 + 증명(올린 기기의 삭제 키 또는 비밀번호 확인값)을 요구한다.
 *   비밀번호를 모르는 사람이 남의 잠긴 파일을 지우지 못하게 한다.
 */
export function registerLockedRoutes(app: Express, roomAuthFromBody: RequestHandler): void {
    const enabled: RequestHandler = (_req, res, next) => {
        if (!getR2Service().isLockedEnabled()) {
            fail(res, 503, '비밀번호 잠금을 사용할 수 없습니다', 'LOCKED_DISABLED');
            return;
        }
        next();
    };

    /** 풀기 전에 필요한 공개 정보: salt(비밀번호 파생용), 평문 크기, 남은 시도 */
    app.get('/api/r2/locked/meta/:roomId/:id', enabled, async (req, res) => {
        try {
            const { roomId, id } = req.params;
            if (!isRoomId(roomId) || !isLockId(id)) {
                fail(res, 400, '잘못된 요청입니다', 'INVALID_REQUEST');
                return;
            }
            const obj = await getR2Service().getLockedObject(roomId, id);
            if (!obj) {
                fail(res, 404, '잠긴 파일을 찾을 수 없습니다', 'LOCKED_NOT_FOUND');
                return;
            }
            res.setHeader('Cache-Control', 'no-store');
            res.json({
                v: LOCK_VERSION,
                salt: obj.meta.salt,
                size: Number(obj.meta.pt),
                rs: LOCK_RECORD_SIZE,
                remaining: unlockRemaining(obj.meta.vh, quotaKeyFromRequest(req)),
            });
        } catch (error) {
            logger.error('[API] 잠금 메타 조회 오류:', error);
            res.status(500).json({ error: '잠금 정보 조회 실패' });
        }
    });

    /** 비밀번호 확인값(verifier)이 맞으면 짧은 다운로드 URL과 복호화에 필요한 감싼 키 등을 준다 */
    app.post('/api/r2/locked/unlock', enabled, async (req, res) => {
        try {
            const { roomId, id, verifier } = req.body ?? {};
            if (!isRoomId(roomId) || !isLockId(id) || !isVerifier(verifier)) {
                fail(res, 400, '잘못된 요청입니다', 'INVALID_REQUEST');
                return;
            }
            const r2 = getR2Service();
            const obj = await r2.getLockedObject(roomId, id);
            if (!obj) {
                fail(res, 404, '잠긴 파일을 찾을 수 없습니다', 'LOCKED_NOT_FOUND');
                return;
            }
            const { meta, ctSize } = obj;
            res.setHeader('Cache-Control', 'no-store');

            const check = checkVerifier(meta.vh, verifier, quotaKeyFromRequest(req));
            if (!check.ok) {
                const msg = check.code === 'LOCKED_OUT' ? '시도 횟수를 모두 썼습니다' : '비밀번호가 맞지 않습니다';
                fail(res, check.status, msg, check.code, { remaining: check.remaining });
                return;
            }

            const url = await r2.getLockedDownloadUrl(roomId, id, LOCKED_DOWNLOAD_EXPIRES_SEC);
            res.json({
                url,
                // R2 직접 접속이 막힌 망용: 같은 60초짜리 우리 도메인 받기 경로 (암호문만 흐른다)
                proxyPath: lockedProxyPath(roomId, id, LOCKED_DOWNLOAD_EXPIRES_SEC),
                expiresIn: LOCKED_DOWNLOAD_EXPIRES_SEC,
                size: Number(meta.pt),
                ctSize,
                rs: LOCK_RECORD_SIZE,
                np: meta.np,
                wk: meta.wk,
                wkIv: meta.wkiv,
                en: meta.en,
                enIv: meta.eniv,
            });
        } catch (error) {
            logger.error('[API] 잠금 해제 오류:', error);
            res.status(500).json({ error: '잠금 해제 실패' });
        }
    });

    /**
     * 잠긴 파일 암호문을 우리 도메인으로 받는다 (R2 직접 접속이 막힌 망용).
     * unlock이 준 60초 서명(exp·sig)이 맞아야 한다. 서명은 받기 시작할 때만 확인한다.
     * 응답은 암호문 그대로라 서버도 내용을 볼 수 없다.
     */
    app.get('/api/r2/locked/file/:roomId/:id', enabled, async (req, res) => {
        let counted: string | null = null;
        try {
            const { roomId, id } = req.params;
            if (!isRoomId(roomId) || !isLockId(id)) {
                fail(res, 400, '잘못된 요청입니다', 'INVALID_REQUEST');
                return;
            }
            const check = verifyLockedProxySig(roomId, id, req.query.exp, req.query.sig);
            if (check !== 'valid') {
                fail(res, 403, check === 'expired' ? '받기 주소가 만료되었습니다' : '받기 주소가 올바르지 않습니다',
                    check === 'expired' ? 'PROXY_LINK_EXPIRED' : 'PROXY_LINK_INVALID');
                return;
            }
            const ip = quotaKeyFromRequest(req);
            const perIp = downloadInFlightByIp.get(ip) ?? 0;
            if (downloadInFlight >= PROXY_DOWNLOAD_MAX_CONCURRENT || perIp >= PROXY_DOWNLOAD_MAX_CONCURRENT_PER_IP) {
                res.setHeader('Retry-After', '2');
                fail(res, 429, '받기가 몰렸습니다. 잠시 뒤 다시 시도해 주세요', 'PROXY_BUSY');
                return;
            }
            downloadInFlight++;
            downloadInFlightByIp.set(ip, perIp + 1);
            counted = ip;

            const obj = await getR2Service().getLockedObjectStream(roomId, id);
            if (!obj) {
                fail(res, 404, '잠긴 파일을 찾을 수 없습니다', 'LOCKED_NOT_FOUND');
                return;
            }
            res.status(200);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-store');
            if (typeof obj.contentLength === 'number') res.setHeader('Content-Length', String(obj.contentLength));

            const body = obj.body as NodeJS.ReadableStream & { destroy?: (e?: Error) => void };
            await new Promise<void>((resolve) => {
                let idle: NodeJS.Timeout | undefined;
                let ended = false;
                const finish = () => { if (ended) return; ended = true; if (idle) clearTimeout(idle); resolve(); };
                const kick = () => {
                    if (idle) clearTimeout(idle);
                    idle = setTimeout(() => {
                        body.destroy?.(new Error('프록시 받기가 멈췄습니다'));
                        res.destroy();
                        finish();
                    }, PROXY_DOWNLOAD_IDLE_MS);
                };
                kick();
                body.on('data', kick);
                body.on('error', (e: Error) => {
                    logger.warn(`[API] 잠금 프록시 받기 중 원본 오류: ${e.message}`);
                    res.destroy(e);
                    finish();
                });
                // 받는 쪽이 끊으면 R2 읽기도 멈춘다
                res.on('close', () => { if (!res.writableFinished) body.destroy?.(); finish(); });
                res.on('finish', finish);
                body.pipe(res);
            });
        } catch (error) {
            logger.error('[API] 잠금 프록시 받기 오류:', error);
            if (!res.headersSent) res.status(502).json({ error: '받기 실패', code: 'PROXY_DOWNLOAD_FAILED' });
            else res.destroy();
        } finally {
            if (counted !== null) {
                downloadInFlight--;
                const left = (downloadInFlightByIp.get(counted) ?? 1) - 1;
                if (left <= 0) downloadInFlightByIp.delete(counted);
                else downloadInFlightByIp.set(counted, left);
            }
        }
    });

    /**
     * 잠긴 파일 삭제. body: {roomId, id, deleteKey?, verifier?}
     * 삭제 키(올린 기기)가 맞거나, 비밀번호 확인값이 맞을 때만 지운다. 둘 다 없으면 403.
     */
    app.post('/api/r2/locked/delete', enabled, roomAuthFromBody, async (req, res) => {
        try {
            const { roomId, id, deleteKey, verifier } = req.body ?? {};
            if (
                !isRoomId(roomId) ||
                !isLockId(id) ||
                (deleteKey !== undefined && !isDeleteKey(deleteKey)) ||
                (verifier !== undefined && !isVerifier(verifier))
            ) {
                fail(res, 400, '잘못된 요청입니다', 'INVALID_REQUEST');
                return;
            }
            const r2 = getR2Service();
            const obj = await r2.getLockedObject(roomId, id);
            if (!obj) {
                fail(res, 404, '잠긴 파일을 찾을 수 없습니다', 'LOCKED_NOT_FOUND');
                return;
            }

            const ownerOk = typeof deleteKey === 'string' && hashMatches(deleteKey, obj.meta.dh);
            if (!ownerOk) {
                if (typeof verifier !== 'string') {
                    fail(res, 403, '비밀번호가 필요합니다', 'DELETE_FORBIDDEN');
                    return;
                }
                const check = checkVerifier(obj.meta.vh, verifier, quotaKeyFromRequest(req));
                if (!check.ok) {
                    const msg = check.code === 'LOCKED_OUT' ? '시도 횟수를 모두 썼습니다' : '비밀번호가 맞지 않습니다';
                    fail(res, check.status, msg, check.code, { remaining: check.remaining });
                    return;
                }
            }

            await r2.deleteLockedFile(roomId, id);
            deleteUploader(roomId, id);
            deleteContentHash(roomId, id);
            removeFolderFile(roomId, id);
            res.json({ success: true });
        } catch (error) {
            logger.error('[API] 잠긴 파일 삭제 오류:', error);
            res.status(500).json({ error: '파일 삭제 실패' });
        }
    });
}
