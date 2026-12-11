import { httpServer } from '../server';
import { AddressInfo } from 'net';
import { Readable } from 'stream';
import { issueRoomToken } from '../utils/roomToken';
import { R2Service } from '../services/r2Service';
import { resetDailyQuota } from '../utils/dailyQuota';
import { resetMultipartStore, MULTIPART_PART_SIZE } from '../utils/multipartStore';
import { resetProxyPartLimiter } from '../routes/multipart';

const MB = 1024 * 1024;
const PART = MULTIPART_PART_SIZE;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readJson = async (res: Response): Promise<any> => res.json();

describe('멀티파트 파트 프록시 업로드 (R2 직접 접속 차단망 우회)', () => {
  let baseUrl: string;
  let spies: Record<string, jest.SpyInstance>;
  let received: number;

  beforeAll((done) => {
    process.env.R2_ACCOUNT_ID = 'test-account';
    process.env.R2_ACCESS_KEY_ID = 'test-key';
    process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
    process.env.R2_BUCKET_NAME = 'test-bucket';
    process.env.R2_PUBLIC_URL = 'https://store.test';
    delete process.env.MAX_FILE_SIZE_MB;
    delete process.env.MAX_ROOM_SIZE_MB;
    delete process.env.DAILY_UPLOAD_QUOTA_GB;
    httpServer.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
      done();
    });
  });
  afterAll((done) => { httpServer.close(() => done()); });

  beforeEach(() => {
    resetDailyQuota();
    resetMultipartStore();
    resetProxyPartLimiter();
    received = 0;
    const proto = R2Service.prototype;
    spies = {
      room: jest.spyOn(proto, 'getRoomTotalSize').mockResolvedValue(0),
      create: jest.spyOn(proto, 'createMultipartUpload').mockImplementation(async (roomId, fileName) => ({
        uploadId: `up-${Math.random().toString(36).slice(2)}`,
        key: `${roomId}/${fileName}`,
        fileName,
      })),
      part: jest.spyOn(proto, 'uploadPartStream').mockImplementation(async (_k, _id, _n, body: NodeJS.ReadableStream) => {
        for await (const chunk of body as Readable) received += (chunk as Buffer).length;
        return '"etag-1"';
      }),
    };
  });
  afterEach(() => Object.values(spies).forEach((s) => s.mockRestore()));

  const create = async (size: number, room = 'room-a') => {
    const res = await fetch(`${baseUrl}/api/r2/multipart/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Room-Token': issueRoomToken(room) },
      body: JSON.stringify({ roomId: room, fileName: 'a.bin', contentType: 'application/octet-stream', size }),
    });
    return readJson(res);
  };
  const put = (q: Record<string, string | number>, body: Buffer, opts: { token?: string | null } = {}) => {
    const qs = new URLSearchParams(Object.entries(q).map(([k, v]): [string, string] => [k, String(v)])).toString();
    const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
    const token = opts.token === undefined ? issueRoomToken(String(q.roomId)) : opts.token;
    if (token) headers['X-Room-Token'] = token;
    return fetch(`${baseUrl}/api/r2/multipart/part?${qs}`, { method: 'PUT', headers, body });
  };

  test('정상: 파트를 스트림으로 R2에 전달하고 ETag를 돌려준다', async () => {
    const size = 3 * MB;
    const c = await create(size);
    const res = await put({ roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 1, size }, Buffer.alloc(size, 1));
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ etag: '"etag-1"', partNumber: 1 });
    expect(received).toBe(size);
  });

  test('룸 토큰이 없거나 다른 룸 토큰이면 401', async () => {
    const size = MB;
    const c = await create(size);
    const q = { roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 1, size };
    expect((await put(q, Buffer.alloc(size), { token: null })).status).toBe(401);
    expect((await put(q, Buffer.alloc(size), { token: issueRoomToken('room-b') })).status).toBe(401);
    expect(spies.part).not.toHaveBeenCalled();
  });

  test('다른 룸의 키/업로드는 403', async () => {
    const size = MB;
    const c = await create(size, 'room-a');
    const res = await put({ roomId: 'room-b', uploadId: c.uploadId, key: c.key, partNumber: 1, size }, Buffer.alloc(size));
    expect(res.status).toBe(403);
    expect(spies.part).not.toHaveBeenCalled();
  });

  test('Content-Length가 파트 길이와 다르면 400, R2 호출 없음', async () => {
    const size = 3 * MB;
    const c = await create(size);
    const res = await put({ roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 1, size }, Buffer.alloc(size - 1));
    expect(res.status).toBe(400);
    expect((await readJson(res)).code).toBe('INVALID_PART_SIZE');
    expect(spies.part).not.toHaveBeenCalled();
  });

  test('범위 밖 partNumber는 400', async () => {
    const size = MB;
    const c = await create(size);
    const res = await put({ roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 2, size }, Buffer.alloc(size));
    expect(res.status).toBe(400);
    expect((await readJson(res)).code).toBe('INVALID_PART_NUMBERS');
  });

  test('마지막 파트는 나머지 길이만 허용', async () => {
    const size = PART + 5;
    const c = await create(size);
    expect(c.partCount).toBe(2);
    const ok = await put({ roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 2, size }, Buffer.alloc(5));
    expect(ok.status).toBe(200);
    const bad = await put({ roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 2, size }, Buffer.alloc(6));
    expect(bad.status).toBe(400);
  });

  test('create 없이 임의 업로드에 쓰려 하면 size 없이는 404, 잘못된 size는 400', async () => {
    const q = { roomId: 'room-a', uploadId: 'x', key: 'room-a/x.bin', partNumber: 1 };
    expect((await put(q, Buffer.alloc(10))).status).toBe(404);
    expect((await put({ ...q, size: 0 }, Buffer.alloc(10))).status).toBe(400);
  });

  test('1:1(private) 방은 일반 프록시 경로에서 400', async () => {
    const res = await put({ roomId: 'prv-abc', uploadId: 'x', key: 'prv-abc/x', partNumber: 1, size: 10 }, Buffer.alloc(10));
    expect(res.status).toBe(400);
    expect((await readJson(res)).code).toBe('PRIVATE_ROOM_LOCKED_ONLY');
  });

  test('동시 처리 상한을 넘으면 429 PROXY_BUSY', async () => {
    const size = MB;
    const c = await create(size);
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    spies.part.mockImplementation(async (_k: string, _i: string, _n: number, body: NodeJS.ReadableStream) => {
      for await (const _ of body as Readable) { /* drain */ }
      await gate;
      return '"e"';
    });
    const q = { roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 1, size };
    const inflight = Array.from({ length: 6 }, () => put(q, Buffer.alloc(size)));
    await new Promise((r) => setTimeout(r, 300));
    const busy = await put(q, Buffer.alloc(size));
    expect(busy.status).toBe(429);
    expect((await readJson(busy)).code).toBe('PROXY_BUSY');
    release();
    expect((await Promise.all(inflight)).every((r) => r.status === 200)).toBe(true);
  });

  test('본문을 소비하지 않고 업로드가 실패해도 유휴 타이머가 uncaughtException을 만들지 않는다', async () => {
    process.env.PROXY_PART_IDLE_MS_OVERRIDE = '150';
    const uncaught: Error[] = [];
    const onUncaught = (e: Error) => { uncaught.push(e); };
    process.on('uncaughtException', onUncaught);
    try {
      const size = MB;
      const c = await create(size);
      spies.part.mockImplementation(async () => { throw new Error('ECONNRESET'); });
      const q = { roomId: 'room-a', uploadId: c.uploadId, key: c.key, partNumber: 1, size };
      const res = await put(q, Buffer.alloc(size));
      expect(res.status).toBe(502);
      expect((await readJson(res)).code).toBe('PROXY_PART_FAILED');
      // 유휴 시간(150ms)을 충분히 넘겨 기다린다
      await new Promise((r) => setTimeout(r, 500));
      expect(uncaught).toEqual([]);

      // 슬롯이 복구되어 이후 요청이 정상 처리된다 (동시 상한 6 초과 시 429)
      spies.part.mockImplementation(async (_k, _i, _n, body: NodeJS.ReadableStream) => {
        for await (const _ of body as Readable) { /* drain */ }
        return '"e"';
      });
      const results = await Promise.all(Array.from({ length: 6 }, () => put(q, Buffer.alloc(size))));
      expect(results.every((r) => r.status === 200)).toBe(true);
    } finally {
      process.off('uncaughtException', onUncaught);
      delete process.env.PROXY_PART_IDLE_MS_OVERRIDE;
    }
  });
});
