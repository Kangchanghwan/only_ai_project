import { readFileSync } from 'fs';
import { join } from 'path';
import express from 'express';
import { AddressInfo } from 'net';
import { Server } from 'http';
import webpush from 'web-push';
import { ALERT_COOLDOWN_MS, AlertMessage, deliverAlert, MAX_TRACKED, SecurityMonitor, securityMonitor } from '../services/securityAlert';
import { createApiRateLimiter } from '../middleware/apiRateLimit';
import { requireRoomToken } from '../middleware/roomAuth';
import logger from '../utils/logger';

describe('SecurityMonitor: 기준과 묶음', () => {
  let t: number;
  let sent: AlertMessage[];
  let m: SecurityMonitor;
  beforeEach(() => {
    jest.useFakeTimers();
    t = Date.UTC(2026, 11, 26, 19, 42, 54);
    sent = [];
    m = new SecurityMonitor({ now: () => t, deliver: async (a) => { sent.push(a); } });
  });
  afterEach(() => { m.reset(); jest.useRealTimers(); });

  test('방 ID 형식 조작은 한 번에 알리고 시각·요청을 담는다. IP는 담지 않는다', () => {
    m.record('room_id_format', '203.0.113.7', 'POST /api/r2/presigned-url');
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toContain('방 ID 조작');
    expect(sent[0].text).toContain('04:42');
    expect(sent[0].text).toContain('POST /api/r2/presigned-url');
    expect(JSON.stringify(sent)).not.toMatch(/203\.0\.113\.7|IP/);
  });

  test('인증 실패는 한 IP에서 5분 안에 10번이어야 알린다', () => {
    for (let i = 0; i < 9; i++) m.record('auth_fail', 'a', 'GET /x');
    for (let i = 0; i < 9; i++) m.record('auth_fail', `ip-${i}`, 'GET /x');
    expect(sent).toHaveLength(0);
    m.record('auth_fail', 'a', 'GET /x');
    expect(sent).toHaveLength(1);
  });

  test('천천히 나는 인증 실패는 알리지 않는다', () => {
    for (let i = 0; i < 40; i++) { m.record('auth_fail', 'a', 'GET /x'); t += 60_000; }
    expect(sent).toHaveLength(0);
  });

  test('이어지는 공격은 10분 뒤 한 번으로 묶고, 끝나면 다시 처음부터 센다', () => {
    m.record('room_id_format', 'a', 'POST /p');
    for (let i = 0; i < 300; i++) m.record('room_id_format', `ip-${i % 7}`, `POST /q${i % 5}`);
    expect(sent).toHaveLength(1);
    jest.advanceTimersByTime(ALERT_COOLDOWN_MS);
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain('300번 더');
    expect(sent[1].text).toContain('외 2');
    expect(sent[1].text).not.toMatch(/ip-/i);
    jest.advanceTimersByTime(ALERT_COOLDOWN_MS * 3);
    expect(sent).toHaveLength(2);
    m.record('room_id_format', 'a', 'POST /p');
    expect(sent).toHaveLength(3);
  });

  test('거절은 10분에 100번이면 알리고, 이어지면 1시간 뒤 한 번 요약한다', () => {
    for (let i = 0; i < 99; i++) m.record('rate_limited', '', 'GET /api/r2/locked/meta');
    expect(sent).toHaveLength(0);
    m.record('rate_limited', '', 'POST /api/r2/locked/unlock');
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toBe('요청 거절 급증');
    expect(sent[0].text).toContain('100번');
    expect(sent[0].text).toContain('GET /api/r2/locked/meta, POST /api/r2/locked/unlock');
    for (let i = 0; i < 24_000; i++) m.record('rate_limited', '', 'GET /api/r2/locked/meta');
    jest.advanceTimersByTime(ALERT_COOLDOWN_MS);
    expect(sent).toHaveLength(1);
    jest.advanceTimersByTime(ALERT_COOLDOWN_MS * 5);
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain('60분 동안 24000번 더');
  });

  test('띄엄띄엄 나는 거절은 알리지 않는다', () => {
    for (let i = 0; i < 500; i++) { m.record('rate_limited', '', 'GET /x'); t += 7_000; }
    expect(sent).toHaveLength(0);
  });

  test('IP를 바꿔 가며 보내도 세는 양이 상한을 넘지 않는다', () => {
    for (let i = 0; i < MAX_TRACKED + 500; i++) m.record('auth_fail', `ip-${i}`, 'GET /x');
    expect((m as unknown as { hits: Map<string, unknown> }).hits.size).toBe(MAX_TRACKED);
  });

  test('IP와 요청 내용은 로그에 남기지 않는다', () => {
    const info = jest.spyOn(logger, 'info').mockImplementation(() => undefined);
    m.record('room_id_format', '203.0.113.7', 'POST /secret-path');
    expect(JSON.stringify(info.mock.calls)).not.toMatch(/203\.0\.113\.7|secret-path/);
    info.mockRestore();
  });
});

describe('securityMonitor 미들웨어: 무엇을 세나', () => {
  let server: Server;
  let base: string;
  const rec: string[][] = [];
  const fake = { record: (...a: string[]) => { rec.push(a); } } as unknown as SecurityMonitor;
  beforeAll((done) => {
    const app = express();
    app.use(express.json());
    app.use('/api', securityMonitor(() => fake, () => true));
    app.post('/api/up', requireRoomToken((q) => q.body?.roomId), (_q, r) => { r.json({ ok: true }); });
    app.get('/api/file/:id', (_q, r) => { r.status(404).json({}); });
    app.get('/api/expired', (_q, r) => { r.locals.security = 'skip'; r.status(401).json({}); });
    server = app.listen(0, () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); });
  });
  afterAll((done) => { server.close(() => done()); });
  beforeEach(() => { rec.length = 0; });
  const up = (roomId: unknown) => fetch(`${base}/api/up`, {
    method: 'POST', body: JSON.stringify({ roomId }),
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.9' },
  });

  test('배열 방 ID → 형식 조작, 토큰 없음 → 인증 실패, 실제 접속 IP를 쓴다', async () => {
    await up(['room-shared']);
    await up('room-shared');
    expect(rec).toEqual([
      ['room_id_format', '198.51.100.9', 'POST /api/up'],
      ['auth_fail', '198.51.100.9', 'POST /api/up'],
    ]);
  });

  test('없는 주소는 세고, 없는 파일(정상 404)과 만료 토큰은 세지 않는다. 쿼리는 남기지 않는다', async () => {
    await fetch(`${base}/api/admin?token=abc`);
    await fetch(`${base}/api/file/1`);
    await fetch(`${base}/api/expired`);
    expect(rec.map((r) => [r[0], r[2]])).toEqual([['unknown_api', 'GET /api/admin']]);
  });
});

describe('요청 제한이 거절한 요청도 센다 (server.ts와 같은 순서)', () => {
  test('넘친 만큼만 세고, 방·파일 id와 IP는 넘기지 않는다', async () => {
    const rec: string[][] = [];
    const app = express();
    app.use('/api', securityMonitor(() => ({ record: (...a: string[]) => { rec.push(a); } }) as unknown as SecurityMonitor, () => true));
    app.use('/api', createApiRateLimiter(() => 0).middleware);
    app.get('/api/r2/locked/meta/:roomId/:id', (_q, r) => { r.json({}); });
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      for (let i = 0; i < 245; i++) await (await fetch(`${base}/api/r2/locked/meta/prv-g-abc${i}/0f${i}?a=1`, { headers: { 'cf-connecting-ip': '198.51.100.9' } })).text();
      expect(rec).toEqual(Array(5).fill(['rate_limited', '', 'GET /api/r2/locked/meta']));
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
  test('server.ts에서 감지가 요청 제한보다 먼저 등록된다', () => {
    const src = readFileSync(join(__dirname, '../server.ts'), 'utf8');
    expect(src.indexOf("app.use('/api', securityMonitor()")).toBeGreaterThan(0);
    expect(src.indexOf("app.use('/api', securityMonitor()")).toBeLessThan(src.indexOf("app.use('/api', createApiRateLimiter()"));
  });
});

describe('deliverAlert: 폰 앱 → 웹 알림', () => {
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'BB', auth: 'AA' } };
  const env = process.env;
  let push: jest.SpyInstance;
  let http: jest.SpyInstance;
  const reply = (o: object, status = 200) => new Response(JSON.stringify(o), { status });
  beforeEach(() => {
    process.env = { ...env, ALERT_URL: 'https://relay.test/alert', ALERT_TOKEN: 't', OWNER_PUSH_SUBSCRIPTION: JSON.stringify(sub), VAPID_PUBLIC_KEY: 'p', VAPID_PRIVATE_KEY: 'k' };
    push = jest.spyOn(webpush, 'sendNotification').mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    http = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => { process.env = env; jest.restoreAllMocks(); });
  const msg = { title: '제목', text: '내용' };

  test('폰이 받으면 웹 알림은 보내지 않는다', async () => {
    http.mockResolvedValueOnce(reply({ id: '1', delivered: true }));
    await deliverAlert(msg, 1);
    expect(push).not.toHaveBeenCalled();
  });
  test('늦게라도 받으면 웹 알림은 보내지 않는다', async () => {
    http.mockResolvedValueOnce(reply({ id: '1', delivered: false })).mockResolvedValueOnce(reply({ delivered: true }));
    await deliverAlert(msg, 1);
    expect(http.mock.calls[1][0]).toBe('https://relay.test/alert/1');
    expect(push).not.toHaveBeenCalled();
  });
  test('끝내 못 받거나 중계 서버가 죽으면 웹 알림으로 보낸다', async () => {
    http.mockResolvedValueOnce(reply({ id: '1', delivered: false })).mockResolvedValueOnce(reply({ delivered: false }));
    await deliverAlert(msg, 1);
    http.mockRejectedValueOnce(new Error('down'));
    await deliverAlert(msg, 1);
    expect(push).toHaveBeenCalledTimes(2);
  });
  test('예비 통로도 없으면 오류를 던져 로그로 남게 한다', async () => {
    delete process.env.OWNER_PUSH_SUBSCRIPTION;
    http.mockRejectedValueOnce(new Error('down'));
    await expect(deliverAlert(msg, 1)).rejects.toThrow('예비');
  });
  test('설정이 없으면 아무것도 하지 않는다', async () => {
    delete process.env.ALERT_TOKEN;
    await deliverAlert(msg, 1);
    expect(http).not.toHaveBeenCalled();
  });
});
