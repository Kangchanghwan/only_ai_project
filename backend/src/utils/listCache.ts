/**
 * 파일 목록 응답 단기 캐시 (GET /api/r2/files/:roomId).
 * 같은 룸·같은 쿼리의 반복 조회(재접속 폭주, 두 룸 동시 로드 등)가 R2 목록 호출을 매번 만들지 않게 한다.
 * 파일이 바뀌는 경로는 invalidateFileList(roomId)로 즉시 비운다. TTL은 짧게 둔다.
 */
export const FILE_LIST_TTL_MS = 2000;
const MAX_ROOMS = 2000;
const MAX_KEYS_PER_ROOM = 20;

interface Entry { exp: number; body: unknown }
const byRoom = new Map<string, Map<string, Entry>>();

/** 테스트 환경에서는 요청 간 오염을 막기 위해 끈다 (FILE_LIST_CACHE_FORCE=1이면 켠다) */
const enabled = (): boolean => process.env.NODE_ENV !== 'test' || process.env.FILE_LIST_CACHE_FORCE === '1';

export const getCachedFileList = (roomId: string, key: string, now: number = Date.now()): unknown | undefined => {
    if (!enabled()) return undefined;
    const e = byRoom.get(roomId)?.get(key);
    if (!e) return undefined;
    if (e.exp <= now) { byRoom.get(roomId)?.delete(key); return undefined; }
    return e.body;
};

export const setCachedFileList = (roomId: string, key: string, body: unknown, now: number = Date.now()): void => {
    let m = byRoom.get(roomId);
    if (!m) {
        while (byRoom.size >= MAX_ROOMS) {
            const oldest = byRoom.keys().next().value;
            if (oldest === undefined) break;
            byRoom.delete(oldest);
        }
        byRoom.set(roomId, (m = new Map()));
    }
    if (m.size >= MAX_KEYS_PER_ROOM) m.clear();
    m.set(key, { exp: now + FILE_LIST_TTL_MS, body });
};

export const invalidateFileList = (roomId: string): void => { byRoom.delete(roomId); };
export const resetFileListCache = (): void => byRoom.clear();
