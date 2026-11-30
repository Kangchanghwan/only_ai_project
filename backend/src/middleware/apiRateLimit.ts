import type { Request, Response, NextFunction } from 'express';
import { extractClientIp, normalizeIp } from '../utils/clientIp';
import { TokenBucket } from '../utils/tokenBucket';
import { startSweeper } from '../utils/sweeper';

/**
 * /api 공통 IP별 토큰 버킷. 학교·사무실처럼 한 공유기 뒤에 여러 명이 있어도 막지 않도록 넉넉히 잡는다.
 * 일반: 버스트 240, 지속 4회/초(분당 240). 파일 목록 조회: 버스트 600, 지속 10회/초.
 * env API_RATE_LIMIT_DISABLED=1 이면 끈다.
 */
export const API_BUCKET = { capacity: 240, refillPerSec: 4 };
export const FILE_LIST_BUCKET = { capacity: 600, refillPerSec: 10 };
export const API_RATE_MAX_BUCKETS = 20_000;
const IDLE_MS = 10 * 60 * 1000;

interface Slot { bucket: TokenBucket; last: number }

export interface ApiRateLimiter {
    middleware: (req: Request, res: Response, next: NextFunction) => void;
    size: () => number;
}

/** 빠른 보내기는 자체 제한(IP 버킷·동시 요청 상한)이 있어 여기서는 건너뛴다 */
const SKIP = (req: Request): boolean => req.method === 'OPTIONS' || req.path === '/quick-send';

export const createApiRateLimiter = (now: () => number = Date.now): ApiRateLimiter => {
    const general = new Map<string, Slot>();
    const lists = new Map<string, Slot>();

    const sweep = (): void => {
        const t = now();
        for (const m of [general, lists]) for (const [k, v] of m) if (t - v.last > IDLE_MS) m.delete(k);
    };
    const take = (m: Map<string, Slot>, key: string, cfg: { capacity: number; refillPerSec: number }): boolean => {
        let slot = m.get(key);
        if (!slot) {
            if (m.size >= API_RATE_MAX_BUCKETS) {
                sweep();
                while (m.size >= API_RATE_MAX_BUCKETS) {
                    const oldest = m.keys().next().value;
                    if (oldest === undefined) break;
                    m.delete(oldest);
                }
            }
            slot = { bucket: new TokenBucket(cfg.capacity, cfg.refillPerSec, now), last: now() };
            m.set(key, slot);
        }
        slot.last = now();
        return slot.bucket.tryConsume();
    };

    const middleware = (req: Request, res: Response, next: NextFunction): void => {
        if (process.env.API_RATE_LIMIT_DISABLED === '1' || SKIP(req)) { next(); return; }
        startSweeper(sweep, 5 * 60 * 1000);
        const ip = extractClientIp({ headers: req.headers, address: req.socket?.remoteAddress });
        if (!ip) { next(); return; }
        const key = normalizeIp(ip);
        // 파일 목록 조회는 별도(더 큰) 버킷, 나머지는 일반 버킷
        const isList = req.method === 'GET' && req.path.startsWith('/r2/files/');
        const ok = isList ? take(lists, key, FILE_LIST_BUCKET) : take(general, key, API_BUCKET);
        if (!ok) {
            res.setHeader('Retry-After', '1');
            res.status(429).json({ error: '요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요', code: 'RATE_LIMITED' });
            return;
        }
        next();
    };
    return { middleware, size: () => general.size + lists.size };
};
