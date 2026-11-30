/**
 * 파일 내용 지문 기록 (서버 메모리). key = `${roomId}/${fileName}` → h (64 hex).
 * 폴더 공유가 "방에 이미 같은 내용이 있는지" 판단할 때 쓴다. 24시간 뒤 만료되며,
 * 파일 삭제/룸 정리 시 제거한다. 잘못된 값과 global 방은 조용히 무시한다(옛 기기 호환).
 * prv 방의 h 는 방 구성원만 아는 열쇠로 만든 HMAC 이라 서버는 내용을 알 수 없다.
 */
import { invalidateFileList } from './listCache';
export const CONTENT_HASH_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 50000;
const HASH_RE = /^[0-9a-f]{64}$/;
/** global(전체 공유) 방 ID: 지문을 받지 않는다 */
const GLOBAL_ROOM_ID = 'room-shared';

interface Entry { h: string; at: number }
const entries = new Map<string, Entry>();
const keyOf = (roomId: string, fileName: string) => `${roomId}/${fileName}`;

export const isValidContentHash = (v: unknown): v is string => typeof v === 'string' && HASH_RE.test(v);

/** 저장했으면 true. 형식이 틀리거나 global 방이면 false(무시) */
export function recordContentHash(roomId: string, fileName: string, h: unknown, now: number = Date.now()): boolean {
    if (!isValidContentHash(h) || roomId === GLOBAL_ROOM_ID) return false;
    if (entries.size >= MAX_ENTRIES) {
        sweepExpired(now);
        if (entries.size >= MAX_ENTRIES) {
            const oldest = entries.keys().next().value;
            if (oldest !== undefined) entries.delete(oldest);
        }
    }
    entries.delete(keyOf(roomId, fileName));
    entries.set(keyOf(roomId, fileName), { h, at: now });
    invalidateFileList(roomId); // 목록 캐시(2s)가 지문 변화를 가리지 않게
    return true;
}

export function getContentHash(roomId: string, fileName: string, now: number = Date.now()): string | undefined {
    const key = keyOf(roomId, fileName);
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (now - entry.at > CONTENT_HASH_TTL_MS) {
        entries.delete(key);
        return undefined;
    }
    return entry.h;
}

export function deleteContentHash(roomId: string, fileName: string): void {
    entries.delete(keyOf(roomId, fileName));
    invalidateFileList(roomId);
}

export function deleteContentHashesForRoom(roomId: string, keep?: Set<string>): void {
    const prefix = `${roomId}/`;
    for (const key of Array.from(entries.keys())) {
        if (key.startsWith(prefix) && !keep?.has(key.slice(prefix.length))) entries.delete(key);
    }
    invalidateFileList(roomId);
}

export function sweepExpired(now: number = Date.now()): void {
    for (const [key, entry] of entries) {
        if (now - entry.at > CONTENT_HASH_TTL_MS) entries.delete(key);
    }
}

/** 테스트용 */
export function resetContentHashes(): void {
    entries.clear();
}
