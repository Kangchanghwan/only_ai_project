import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto';

/**
 * 텍스트 보관본 봉인: 저장소(R2)에 쓰기 직전에 항목 전체(본문·보낸 사람·시각)를 서버 키로 암호화한다.
 *
 * - 저장소만 새어 나가도(버킷 키 유출·백업 사본) 내용을 읽을 수 없게 한다. 서버는 열 수 있다:
 *   늦게 들어온 기기에 보내 줘야 하기 때문이다. 서버도 못 읽게 하려면 비밀번호 잠금이나 비공개 방을 쓴다.
 * - AES-256-GCM. 객체 키(roomId/textId)를 AAD로 묶어 다른 방 자리로 옮겨 놓으면 열리지 않는다.
 * - 키는 서버 비밀값에서 HKDF로 뽑아 룸 토큰·IP 룸 ID와 섞이지 않는다. 비밀값이 바뀌면 옛 보관본은 못 연다(최대 1일치).
 */
export interface SealedText {
    sealed: 1;
    iv: string;
    ct: string;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;
const HKDF_INFO = 'clipboard-share:text-queue:v1';

const getSecret = (): string => process.env.ROOM_ID_SECRET || process.env.ROOM_TOKEN_SECRET || 'dev-insecure-secret';

let cached: { secret: string; key: Buffer } | null = null;
const keyFor = (secret: string): Buffer => {
    if (cached?.secret !== secret) {
        cached = { secret, key: Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), HKDF_INFO, 32)) };
    }
    return cached.key;
};

export const isSealedText = (v: unknown): v is SealedText => {
    const s = v as Partial<SealedText> | null;
    return !!s && typeof s === 'object' && s.sealed === 1 && typeof s.iv === 'string' && typeof s.ct === 'string';
};

/** 항목을 봉인한다. key는 저장소 객체 키 */
export function sealText(key: string, value: unknown, secret: string = getSecret()): SealedText {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', keyFor(secret), iv);
    cipher.setAAD(Buffer.from(key, 'utf8'));
    const ct = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final(), cipher.getAuthTag()]);
    return { sealed: 1, iv: iv.toString('base64url'), ct: ct.toString('base64url') };
}

/** 봉인을 푼다. 키가 다르거나 내용·자리가 바뀌었으면 null */
export function openText(key: string, sealed: SealedText, secret: string = getSecret()): unknown {
    try {
        const iv = Buffer.from(sealed.iv, 'base64url');
        const data = Buffer.from(sealed.ct, 'base64url');
        if (iv.length !== IV_BYTES || data.length <= TAG_BYTES) return null;
        const decipher = createDecipheriv('aes-256-gcm', keyFor(secret), iv, { authTagLength: TAG_BYTES });
        decipher.setAAD(Buffer.from(key, 'utf8'));
        decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
        const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - TAG_BYTES)), decipher.final()]);
        return JSON.parse(plain.toString('utf8'));
    } catch {
        return null;
    }
}
