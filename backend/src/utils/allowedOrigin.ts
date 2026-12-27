import type { IncomingMessage } from 'http';
import logger from './logger';

/** 우리 도메인. 이 도메인과 모든 서브도메인(office·hwp·media 등)은 https 면 설정 없이 허용한다 */
const OWN_DOMAIN = 'clipboardapp.org';

const configured = (): string[] | null => {
    const raw = process.env.ALLOWED_ORIGINS;
    return raw ? raw.split(',').map((o) => o.trim()).filter(Boolean) : null;
};

const isOwnDomain = (origin: string): boolean => {
    // 글자 그대로 맞는 것만 본다. URL 로 해석하면 'https://a@b' 같은 값이 통과할 여지가 생긴다
    const host = /^https:\/\/([a-z0-9.-]+)$/.exec(origin)?.[1];
    return !!host && (host === OWN_DOMAIN || host.endsWith(`.${OWN_DOMAIN}`));
};

/**
 * 브라우저가 붙이는 Origin 이 우리 사이트인지.
 * - Origin 헤더가 없으면(터미널 클라이언트, iOS 단축어) 브라우저가 아니므로 허용한다. 브라우저의 웹소켓과 외부 사이트 요청에는 항상 붙는다
 * - ALLOWED_ORIGINS 가 비어 있으면 로컬 개발로 보고 localhost 의 모든 포트를 허용한다
 */
export const isAllowedOrigin = (origin: string | undefined): boolean => {
    if (origin === undefined) return true;
    const list = configured();
    if (list ? list.includes(origin) : /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    return isOwnDomain(origin);
};

/**
 * Socket.IO allowRequest. cors 설정은 웹소켓 접속을 막지 않으므로 여기서 거절한다.
 * 같은 네트워크 방은 접속 IP로 정하기 때문에, 막지 않으면 외부 사이트가 방문자의 브라우저로 그 방 입장권을 받는다.
 */
export const allowSocketRequest = (
    req: IncomingMessage,
    decide: (err: string | null | undefined, success: boolean) => void
): void => {
    const ok = isAllowedOrigin(req.headers.origin);
    if (!ok) logger.warn(`[conn] 외부 출처 접속 거절 origin=${JSON.stringify(req.headers.origin?.slice(0, 100))}`);
    decide(null, ok);
};
