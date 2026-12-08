import { createHmac, timingSafeEqual } from 'crypto';

/**
 * 잠금 파일 프록시 받기 서명.
 *
 * R2 직접 접속(*.r2.cloudflarestorage.com)이 막힌 망(일부 학교 등)에서는 unlock이 주는 presigned URL로
 * 암호문을 받을 수 없다. 그래서 unlock이 같은 60초짜리 "우리 도메인" 받기 주소도 함께 준다.
 * 주소에는 roomId·id·만료만 서명되어 실리고, 비밀번호 확인값·키는 들어가지 않는다.
 * 서버는 암호문만 흘려보내므로 내용을 볼 수 없다 (presigned URL과 같은 성질).
 */
const VERSION = 'v1';

const getSecret = (): string =>
    process.env.ROOM_TOKEN_SECRET || process.env.ROOM_ID_SECRET || 'dev-insecure-secret';

/** 룸 토큰·IP 룸 ID와 키가 섞이지 않도록 접두사로 도메인을 나눈다 */
const sign = (roomId: string, id: string, exp: number, secret: string): string =>
    createHmac('sha256', secret).update(`locked-dl:${VERSION}:${roomId}:${id}:${exp}`).digest('base64url');

export type LockedProxyCheck = 'valid' | 'malformed' | 'invalid' | 'expired';

/** `?exp=..&sig=..` 쿼리 값 발급 */
export const issueLockedProxySig = (
    roomId: string,
    id: string,
    ttlSec: number,
    now: number = Date.now(),
    secret: string = getSecret()
): { exp: number; sig: string } => {
    const exp = Math.floor(now / 1000) + ttlSec;
    return { exp, sig: sign(roomId, id, exp, secret) };
};

/** 서명 검증 (상수 시간 비교). 받기 시작 시점에만 본다: 큰 파일이 60초 넘게 걸려도 끊지 않는다 */
export const verifyLockedProxySig = (
    roomId: string,
    id: string,
    exp: unknown,
    sig: unknown,
    now: number = Date.now(),
    secret: string = getSecret()
): LockedProxyCheck => {
    if (typeof exp !== 'string' || !/^\d{1,12}$/.test(exp) || typeof sig !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(sig)) {
        return 'malformed';
    }
    const expNum = Number(exp);
    const expected = Buffer.from(sign(roomId, id, expNum, secret));
    const actual = Buffer.from(sig);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return 'invalid';
    if (Math.floor(now / 1000) >= expNum) return 'expired';
    return 'valid';
};

/** unlock 응답에 넣을 경로 (API 주소는 클라이언트가 앞에 붙인다) */
export const lockedProxyPath = (roomId: string, id: string, ttlSec: number, now: number = Date.now()): string => {
    const { exp, sig } = issueLockedProxySig(roomId, id, ttlSec, now);
    return `/api/r2/locked/file/${roomId}/${id}?exp=${exp}&sig=${sig}`;
};
