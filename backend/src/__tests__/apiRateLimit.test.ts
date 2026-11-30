import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import { createApiRateLimiter, API_BUCKET, FILE_LIST_BUCKET } from '../middleware/apiRateLimit';
import { getCachedFileList, setCachedFileList, invalidateFileList, resetFileListCache, FILE_LIST_TTL_MS } from '../utils/listCache';
import requestLogger from '../middleware/requestLogger';
import logger from '../utils/logger';

describe('apiRateLimit', () => {
    let server: http.Server;
    let base: string;
    let t = 1_000_000;
    beforeAll((done) => {
        const app = express();
        app.use('/api', createApiRateLimiter(() => t).middleware);
        app.get('/api/x', (_q, r) => { r.json({ ok: true }); });
        app.get('/api/r2/files/:id', (_q, r) => { r.json({ ok: true }); });
        app.post('/api/quick-send', (_q, r) => { r.json({ ok: true }); });
        server = app.listen(0, () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); });
    });
    afterAll((done) => { server.close(() => done()); });

    test('일반 API는 버킷 용량을 넘으면 429, 시간이 지나면 다시 허용', async () => {
        const h = { 'x-forwarded-for': '203.0.113.50' };
        for (let i = 0; i < API_BUCKET.capacity; i++) expect((await fetch(`${base}/api/x`, { headers: h })).status).toBe(200);
        const blocked = await fetch(`${base}/api/x`, { headers: h });
        expect(blocked.status).toBe(429);
        expect(((await blocked.json()) as { code: string }).code).toBe('RATE_LIMITED');
        t += 2000;
        expect((await fetch(`${base}/api/x`, { headers: h })).status).toBe(200);
    });

    test('파일 목록은 별도의 더 큰 버킷을 쓰고 일반 버킷을 소모하지 않는다', async () => {
        const h = { 'x-forwarded-for': '203.0.113.51' };
        expect(FILE_LIST_BUCKET.capacity).toBeGreaterThan(API_BUCKET.capacity);
        for (let i = 0; i < API_BUCKET.capacity + 5; i++) expect((await fetch(`${base}/api/r2/files/room-a`, { headers: h })).status).toBe(200);
        expect((await fetch(`${base}/api/x`, { headers: h })).status).toBe(200);
    });

    test('IP별로 분리되고 quick-send는 건너뛴다', async () => {
        const a = { 'x-forwarded-for': '203.0.113.60' };
        for (let i = 0; i < API_BUCKET.capacity; i++) await fetch(`${base}/api/x`, { headers: a });
        expect((await fetch(`${base}/api/x`, { headers: a })).status).toBe(429);
        expect((await fetch(`${base}/api/x`, { headers: { 'x-forwarded-for': '203.0.113.61' } })).status).toBe(200);
        expect((await fetch(`${base}/api/quick-send`, { method: 'POST', headers: a })).status).toBe(200);
    });
});

describe('listCache', () => {
    beforeEach(() => { resetFileListCache(); process.env.FILE_LIST_CACHE_FORCE = '1'; });
    afterEach(() => { delete process.env.FILE_LIST_CACHE_FORCE; });
    test('TTL 안에서는 돌려주고, 지난 뒤·무효화 후에는 비운다', () => {
        setCachedFileList('r', 'k', { a: 1 }, 1000);
        expect(getCachedFileList('r', 'k', 1000 + FILE_LIST_TTL_MS - 1)).toEqual({ a: 1 });
        expect(getCachedFileList('r', 'k', 1000 + FILE_LIST_TTL_MS + 1)).toBeUndefined();
        setCachedFileList('r', 'k', { a: 2 }, 1000);
        invalidateFileList('r');
        expect(getCachedFileList('r', 'k', 1001)).toBeUndefined();
    });
});

describe('requestLogger 운영 샘플링', () => {
    const run = (status: number, nodeEnv: string, rand: number) => {
        const prevEnv = process.env.NODE_ENV;
        process.env.NODE_ENV = nodeEnv;
        const infoSpy = jest.spyOn(logger, 'info').mockImplementation(() => undefined);
        const rnd = jest.spyOn(Math, 'random').mockReturnValue(rand);
        let finish: () => void = () => undefined;
        const res = { statusCode: status, on: (ev: string, cb: () => void) => { if (ev === 'finish') finish = cb; } };
        const req = { method: 'GET', originalUrl: '/api/x', ip: '1.1.1.1', socket: {} };
        requestLogger(req as never, res as never, () => undefined);
        finish();
        const calls = infoSpy.mock.calls.length;
        infoSpy.mockRestore(); rnd.mockRestore(); process.env.NODE_ENV = prevEnv;
        return calls;
    };
    test('운영: 성공한 빠른 요청은 샘플에 안 걸리면 로그가 없다', () => { expect(run(200, 'production', 0.99)).toBe(0); });
    test('운영: 샘플에 걸리면 요청·응답 로그를 남긴다', () => { expect(run(200, 'production', 0.0)).toBe(2); });
    test('개발/테스트: 항상 남긴다', () => { expect(run(200, 'test', 0.99)).toBe(2); });
});
