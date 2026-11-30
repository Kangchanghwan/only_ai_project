import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { issueRoomToken } from '../utils/roomToken';
import { getR2Service } from '../services/r2Service';
import { resetContentHashes, getContentHash } from '../utils/contentHashStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readJson = async (res: Response): Promise<any> => res.json();
type Client = ReturnType<typeof ioClient>;

describe('REST API - 내용 지문(h)', () => {
    let baseUrl: string;
    let client: Client;
    let ipRoomId: string;
    let socketId: string;
    let auth: Record<string, string>;
    const H = 'c'.repeat(64);
    const post = (path: string, body: unknown) =>
        fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) });

    beforeAll((done) => {
        process.env.R2_ACCOUNT_ID = 'test-account';
        process.env.R2_ACCESS_KEY_ID = 'test-key';
        process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
        process.env.R2_BUCKET_NAME = 'test-bucket';
        process.env.R2_PUBLIC_URL = 'https://store.test';
        httpServer.listen(0, () => {
            const port = (httpServer.address() as AddressInfo).port;
            baseUrl = `http://127.0.0.1:${port}`;
            client = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'],
                extraHeaders: { 'x-forwarded-for': '198.51.100.91' },
                auth: { roster: 2 },
            });
            client.on('registered', (p: { ipRoomId: string }) => {
                ipRoomId = p.ipRoomId;
                socketId = client.id as string;
                auth = { 'X-Room-Token': issueRoomToken(ipRoomId) };
                done();
            });
        });
    });
    afterAll((done) => {
        client.disconnect();
        httpServer.close(() => done());
    });
    beforeEach(() => resetContentHashes());
    afterEach(() => jest.restoreAllMocks());

    test('/health features 에 content-hash', async () => {
        const body = await readJson(await fetch(`${baseUrl}/health`));
        expect(body.features).toContain('content-hash');
    });

    test('단일·배치 presign 의 h 를 저장하고 목록에 노출, 삭제하면 제거', async () => {
        const one = await readJson(await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'a.txt', contentType: 'text/plain', socketId, h: H }));
        const batch = await readJson(await post('/api/r2/presigned-urls', {
            roomId: ipRoomId, socketId,
            files: [{ fileName: 'b1.txt', contentType: 'text/plain', h: 'd'.repeat(64) }, { fileName: 'b2.txt', contentType: 'text/plain' }],
        }));
        expect(getContentHash(ipRoomId, one.fileName)).toBe(H);
        expect(getContentHash(ipRoomId, batch.files[0].fileName)).toBe('d'.repeat(64));
        expect(getContentHash(ipRoomId, batch.files[1].fileName)).toBeUndefined();

        const r2 = getR2Service();
        jest.spyOn(r2, 'loadFiles').mockResolvedValue({
            files: [{ name: one.fileName, size: 1, lastModified: '2026-01-01T00:00:00.000Z', url: 'u' }, { name: 'x.txt', size: 1, lastModified: '2025-01-01T00:00:00.000Z', url: 'u' }],
        } as never);
        jest.spyOn(r2, 'listLockedFiles').mockResolvedValue([{ id: 'l'.repeat(32), size: 3, lastModified: '2026-02-01T00:00:00.000Z' }] as never);
        jest.spyOn(r2, 'deleteFile').mockResolvedValue(undefined as never);
        const body = await readJson(await fetch(`${baseUrl}/api/r2/files/${ipRoomId}`, { headers: auth }));
        expect(body.files.find((f: { name: string }) => f.name === one.fileName).h).toBe(H);
        expect(body.files.find((f: { name: string }) => f.name === 'x.txt').h).toBeUndefined();

        const del = await fetch(`${baseUrl}/api/r2/files/${ipRoomId}/${one.fileName}`, { method: 'DELETE', headers: auth });
        expect(del.status).toBe(200);
        expect(getContentHash(ipRoomId, one.fileName)).toBeUndefined();
    });

    test('잘못된 h 는 400 없이 무시한다', async () => {
        const res = await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'a.txt', contentType: 'text/plain', socketId, h: 'XYZ' });
        expect(res.status).toBe(200);
        const body = await readJson(res);
        expect(getContentHash(ipRoomId, body.fileName)).toBeUndefined();
    });
});
