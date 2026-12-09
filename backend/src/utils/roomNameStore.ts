/**
 * 방 이름 보관소(메모리). 서버는 클라이언트가 방 키로 암호화한 이름(암호문)만 받아 그대로 보관·중계한다.
 * 평문 이름은 서버에 닿지 않는다. 방별 최신 한 건과 수정 시각만 둔다.
 */
export interface EncName {
    v: 1;
    iv: string;
    ct: string;
}

export interface StoredRoomName {
    enc: EncName;
    at: number;
}

/** 암호문 각 필드 최대 길이(문자). 30자 이름의 암호문은 base64url 약 100자 */
const MAX_FIELD_CHARS = 512;
const B64U_RE = /^[A-Za-z0-9_-]+$/;
/** 보관 방 수 상한(넘으면 가장 오래 손대지 않은 방부터 지운다) */
const MAX_ROOMS = 20000;

const names = new Map<string, StoredRoomName>();

/** 형식이 맞는 암호문인지 (복호화는 하지 않는다) */
export const isValidEncName = (value: unknown): value is EncName => {
    if (!value || typeof value !== 'object') return false;
    const e = value as Record<string, unknown>;
    if (e.v !== 1) return false;
    for (const k of ['iv', 'ct'] as const) {
        const f = e[k];
        if (typeof f !== 'string' || f.length === 0 || f.length > MAX_FIELD_CHARS || !B64U_RE.test(f)) return false;
    }
    return true;
};

export const getRoomName = (roomId: string): StoredRoomName | null => names.get(roomId) ?? null;

/**
 * 최신 암호문을 저장한다. 수정 시각은 서버가 정하며 이전 값보다 항상 커진다.
 * clientAt(다시 올리는 경우 원래 수정 시각)은 지금 이후일 수 없고, 서버에 더 새 값이 있으면 거절(null)한다.
 */
export const setRoomName = (roomId: string, enc: EncName, clientAt?: unknown, now: number = Date.now()): StoredRoomName | null => {
    const prev = names.get(roomId);
    let at = now;
    if (typeof clientAt === 'number' && Number.isFinite(clientAt) && clientAt > 0) {
        at = Math.min(Math.floor(clientAt), now);
        if (prev && at <= prev.at) return null;
    } else if (prev && at <= prev.at) {
        at = prev.at + 1;
    }
    names.delete(roomId);
    names.set(roomId, { enc: { v: 1, iv: enc.iv, ct: enc.ct }, at });
    if (names.size > MAX_ROOMS) {
        const oldest = names.keys().next().value;
        if (oldest !== undefined) names.delete(oldest);
    }
    return names.get(roomId)!;
};

/** 테스트용 */
export const clearRoomNames = (): void => names.clear();
