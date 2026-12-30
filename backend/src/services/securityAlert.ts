/**
 * @file securityAlert.ts
 * @description 공격으로 보이는 요청을 세어 운영자 폰으로 알린다.
 *
 * - 감지: 방 ID 형식 조작(1번), 없는 API 주소 훑기(1분 10번), 인증 실패 반복(5분 10번). 뒤의 둘은 접속 IP별로 센다.
 *   기준은 2026-12-23~27 운영 로그로 맞췄다(인증 실패 10번 기준 헛알림 0회).
 * - 거절 급증: 429로 거절한 요청이 10분에 100번이면 알린다. 공격보다는 정상 사용자가 막힌 신호다
 *   (2026-12-29 앱이 같은 요청을 되풀이해 2.4만 번 거절됐는데 아무 알림이 없었다). IP를 쓰지 않고 전체를 센다.
 * - 묶음: 같은 종류는 10분(거절 급증은 1시간)에 한 번만 알리고, 그 사이 더 온 것은 그 뒤 한 번에 요약한다.
 * - IP: 횟수를 셀 때 메모리에서만 쓴다. 알림에도 로그에도 남기지 않는다 (공격자가 IP를 계속 바꿔 쓸모가 없었다, 2026-12-27).
 * - 전달: 중계 서버(ALERT_URL) → 폰 앱. 1분 안에 폰이 받지 못하면 웹 알림(OWNER_PUSH_SUBSCRIPTION)으로 한 번 더.
 *   둘 다 안 되면 ERROR 로그를 남겨 ops-watcher가 메일로 알린다.
 * - ALERT_URL·ALERT_TOKEN이 없으면 전부 no-op.
 */
import type { NextFunction, Request, Response } from 'express';
import webpush from 'web-push';
import { extractClientIp } from '../utils/clientIp';
import { maskUrl } from '../utils/logRedact';
import logger from '../utils/logger';
import { isAllowedPushEndpoint, isValidPushKeys } from './pushStore';
import { isPushEnabled } from './pushNotifier';

export type SecurityKind = 'room_id_format' | 'unknown_api' | 'auth_fail' | 'rate_limited';

export const ALERT_COOLDOWN_MS = 10 * 60_000;
export const SECURITY_RULES: Record<SecurityKind, { count: number; windowMs: number; title: string; cooldownMs?: number; note?: string }> = {
    room_id_format: { count: 1, windowMs: 60_000, title: '공격 의심: 방 ID 조작 시도' },
    unknown_api: { count: 10, windowMs: 60_000, title: '공격 의심: 없는 주소 훑기' },
    auth_fail: { count: 10, windowMs: 5 * 60_000, title: '공격 의심: 인증 실패 반복' },
    rate_limited: { count: 100, windowMs: 10 * 60_000, title: '요청 거절 급증', cooldownMs: 60 * 60_000, note: '정상 사용자가 막혔을 수 있음' },
};
export const ALERT_CONFIRM_MS = 60_000;
/** 세고 있는 IP 수 상한. 넘으면 오래된 것부터 버린다 (IP를 바꿔 가며 메모리를 채우지 못하게) */
export const MAX_TRACKED = 5000;
const MAX_PATHS = 3;
const HTTP_TIMEOUT_MS = 15_000;

export interface AlertMessage { title: string; text: string }
export interface AlertDeps {
    now?: () => number;
    deliver?: (message: AlertMessage) => Promise<void>;
}

interface Hits { seen: { t: number; request: string }[] }
interface Burst { total: number; paths: Map<string, number>; firstAt: number; timer: ReturnType<typeof setTimeout> | null }

const kstTime = (t: number): string =>
    new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);

const topKeys = (m: Map<string, number>, n: number): string[] => {
    const keys = [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    return keys.length > n ? [...keys.slice(0, n), `외 ${keys.length - n}`] : keys;
};

const bump = (m: Map<string, number>, key: string, max: number): void => {
    if (m.has(key) || m.size < max) m.set(key, (m.get(key) ?? 0) + 1);
};

export class SecurityMonitor {
    private hits = new Map<string, Hits>();
    private bursts = new Map<SecurityKind, Burst>();
    private readonly now: () => number;
    private readonly deliver: (message: AlertMessage) => Promise<void>;

    constructor(deps: AlertDeps = {}) {
        this.now = deps.now ?? Date.now;
        this.deliver = deps.deliver ?? deliverAlert;
    }

    /** 의심 요청 하나를 센다. 기준을 넘으면 알림을 보낸다. 요청 처리에는 영향을 주지 않는다 */
    record(kind: SecurityKind, ip: string, request: string): void {
        const rule = SECURITY_RULES[kind];
        const t = this.now();

        const burst = this.bursts.get(kind);
        if (burst) { // 이미 알린 일이 이어지는 중: 세기만 하고 나중에 요약한다
            burst.total += 1;
            bump(burst.paths, request, 200);
            return;
        }

        const key = `${kind}|${ip}`;
        const h = this.hits.get(key) ?? { seen: [] };
        h.seen = h.seen.filter((x) => t - x.t < rule.windowMs);
        h.seen.push({ t, request });
        this.hits.delete(key); // 다시 넣어 최근 순서를 유지한다
        this.hits.set(key, h);
        if (this.hits.size > MAX_TRACKED) this.hits.delete(this.hits.keys().next().value as string);
        if (h.seen.length < rule.count) return;

        this.hits.delete(key);
        const paths = new Map<string, number>();
        for (const x of h.seen) bump(paths, x.request, 200);
        this.send(rule.title, [
            `${kstTime(t)} · ${h.seen.length}번 · 모두 거절함`,
            `요청: ${topKeys(paths, MAX_PATHS).join(', ')}`,
            ...(rule.note ? [rule.note] : []),
        ]);
        const next: Burst = { total: 0, paths: new Map(), firstAt: t, timer: null };
        next.timer = setTimeout(() => this.finish(kind), rule.cooldownMs ?? ALERT_COOLDOWN_MS);
        next.timer.unref?.();
        this.bursts.set(kind, next);
    }

    private finish(kind: SecurityKind): void {
        const b = this.bursts.get(kind);
        this.bursts.delete(kind);
        // 뒤따른 요청이 기준에 못 미치면 요약하지 않는다. 형식 조작(기준 1번)은 한 번이라도 알린다
        if (!b || b.total < SECURITY_RULES[kind].count) return;
        this.send(`${SECURITY_RULES[kind].title} (계속됨)`, [
            `${kstTime(b.firstAt)}부터 ${(SECURITY_RULES[kind].cooldownMs ?? ALERT_COOLDOWN_MS) / 60_000}분 동안 ${b.total}번 더 · 모두 거절함`,
            `요청: ${topKeys(b.paths, MAX_PATHS).join(', ')}`,
        ]);
    }

    private send(title: string, lines: string[]): void {
        logger.info(`[Security] ${title}`); // 요청 내용은 로그에 남기지 않는다
        this.deliver({ title, text: lines.join('\n') })
            .catch((error) => logger.error('[Security] 보안 알림을 전달하지 못했습니다:', error instanceof Error ? error.message : 'error'));
    }

    /** 테스트용 */
    reset(): void {
        for (const b of this.bursts.values()) if (b.timer) clearTimeout(b.timer);
        this.bursts.clear();
        this.hits.clear();
    }
}

// === 전달 ===

const alertConfig = (): { url: string; token: string } | null => {
    const url = process.env.ALERT_URL;
    const token = process.env.ALERT_TOKEN;
    return url && token ? { url, token } : null;
};

/** 운영자 폰의 웹 알림 구독 (예비 통로). 형식이 틀리면 null */
const ownerSubscription = (): { endpoint: string; keys: { p256dh: string; auth: string } } | null => {
    try {
        const s = JSON.parse(process.env.OWNER_PUSH_SUBSCRIPTION || 'null');
        return s && isAllowedPushEndpoint(s.endpoint) && isValidPushKeys(s.keys)
            ? { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }
            : null;
    } catch {
        return null;
    }
};

const sendOwnerPush = async (message: AlertMessage): Promise<void> => {
    const sub = ownerSubscription();
    if (!sub || !isPushEnabled()) throw new Error('예비 웹 알림이 설정되지 않음');
    await webpush.sendNotification(
        sub,
        JSON.stringify({ v: 1, title: message.title, body: message.text, tag: 'cs-security', target: 'ip' }),
        {
            TTL: 24 * 3600,
            urgency: 'high',
            timeout: HTTP_TIMEOUT_MS,
            vapidDetails: {
                subject: process.env.VAPID_SUBJECT || 'https://www.clipboardapp.org',
                publicKey: process.env.VAPID_PUBLIC_KEY as string,
                privateKey: process.env.VAPID_PRIVATE_KEY as string,
            },
        },
    );
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms).unref?.(); });

/** 폰 앱으로 보내고, 1분 안에 받지 못하면 웹 알림으로 한 번 더 보낸다 */
export async function deliverAlert(message: AlertMessage, confirmMs: number = ALERT_CONFIRM_MS): Promise<void> {
    const config = alertConfig();
    if (!config) return;
    const headers = { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' };
    try {
        const res = await fetch(config.url, {
            method: 'POST', headers, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
            body: JSON.stringify({ kind: 'security', ...message }),
        });
        if (res.ok) {
            const { id, delivered } = await res.json() as { id: string; delivered: boolean };
            if (delivered) return;
            await wait(confirmMs);
            const again = await fetch(`${config.url}/${id}`, { headers, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
            if (again.ok && (await again.json() as { delivered: boolean }).delivered) return;
        }
    } catch {
        // 중계 서버에 닿지 못했다: 아래 예비 통로로 보낸다
    }
    await sendOwnerPush(message);
}

// === 미들웨어 ===

let singleton: SecurityMonitor | null = null;
export const getSecurityMonitor = (): SecurityMonitor => (singleton ??= new SecurityMonitor());

/** res.locals.security: 라우트가 직접 붙이는 표시. 'skip'은 정상 사용에서도 나는 거절(토큰 만료)이라 세지 않는다 */
const kindOf = (req: Request, res: Response): SecurityKind | null => {
    const mark = res.locals.security as SecurityKind | 'skip' | undefined;
    if (mark === 'skip') return null;
    if (mark) return mark;
    if (res.statusCode === 429) return 'rate_limited';
    if (res.statusCode === 401 || res.statusCode === 403) return 'auth_fail';
    // 맞는 라우트가 없을 때만 req.route가 비어 있다. "파일이 없음" 같은 정상 404는 세지 않는다
    if (res.statusCode === 404 && !req.route) return 'unknown_api';
    return null;
};

/** 방·파일 id를 뺀 기능 주소만 남긴다 (파일마다 주소가 달라 알림에서 묶이지 않는다) */
const featurePath = (path: string): string => {
    const parts = path.split('/');
    const cut = parts.findIndex((p, i) => i > 0 && (/^(room|prv)-|[0-9a-f]{12}/.test(p) || !/^[a-z][a-z0-9-]*$/.test(p)));
    return (cut < 0 ? parts : parts.slice(0, cut)).join('/') || '/';
};

/** /api 응답이 끝날 때 의심 요청과 거절(429)을 센다. 요청 제한보다 먼저 등록해야 제한이 거절한 것도 보인다 */
export const securityMonitor = (monitor: () => SecurityMonitor = getSecurityMonitor, enabled: () => boolean = () => alertConfig() !== null) =>
    (req: Request, res: Response, next: NextFunction): void => {
        if (!enabled()) { next(); return; }
        res.on('finish', () => {
            try {
                const kind = kindOf(req, res);
                if (!kind) return;
                if (kind === 'rate_limited') {
                    monitor().record(kind, '', `${req.method} ${featurePath(req.originalUrl.split('?')[0]).slice(0, 80)}`);
                    return;
                }
                const ip = extractClientIp({ headers: req.headers, address: req.socket.remoteAddress }) ?? '알 수 없음';
                const path = maskUrl(req.originalUrl).split('?')[0].slice(0, 80);
                monitor().record(kind, ip.slice(0, 45), `${req.method} ${path}`);
            } catch (error) {
                logger.error('[Security] 감지 오류:', error instanceof Error ? error.message : 'error');
            }
        });
        next();
    };
