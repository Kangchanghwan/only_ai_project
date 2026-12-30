import logger from '../utils/logger';
import { getCachedFileList, setCachedFileList } from '../utils/listCache';
import { getUploader } from '../utils/uploaderStore';
import { getFolderOf } from '../utils/folderStore';
import { getContentHash } from '../utils/contentHashStore';
import { getR2Service } from './r2Service';

/**
 * 룸 파일 목록 응답 본문. GET /api/r2/files/:roomId 와 접속 직후 보내는 첫 목록(initialLists)이 같은 모양을 쓴다.
 */
export async function buildFileList(roomId: string, limit: number, continuationToken?: string): Promise<object> {
    const cacheKey = `${limit}|${continuationToken ?? ''}`;
    const cached = getCachedFileList(roomId, cacheKey);
    if (cached) return cached as object;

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
    return body;
}
