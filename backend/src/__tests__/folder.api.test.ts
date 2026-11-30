import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { issueRoomToken } from '../utils/roomToken';
import { getR2Service } from '../services/r2Service';
import { resetFolders, getFolderOf } from '../utils/folderStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readJson = async (res: Response): Promise<any> => res.json();
type Client = ReturnType<typeof ioClient>;

describe('REST API - 폴더 공유 메타데이터', () => {
    let baseUrl: string;
    let port: number;
    let client: Client;
    let ipRoomId: string;
    let socketId: string;
    let auth: Record<string, string>;
    const post = (path: string, body: unknown) =>
        fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) });
    const list = async () => readJson(await fetch(`${baseUrl}/api/r2/files/${ipRoomId}`, { headers: auth }));

    beforeAll((done) => {
        process.env.R2_ACCOUNT_ID = 'test-account';
        process.env.R2_ACCESS_KEY_ID = 'test-key';
        process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
        process.env.R2_BUCKET_NAME = 'test-bucket';
        process.env.R2_PUBLIC_URL = 'https://store.test';
        httpServer.listen(0, () => {
            port = (httpServer.address() as AddressInfo).port;
            baseUrl = `http://127.0.0.1:${port}`;
            client = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'],
                extraHeaders: { 'x-forwarded-for': '198.51.100.77' },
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
    beforeEach(() => resetFolders());

    const folder = { id: 'folder-abc1', path: ['photos', '2026'] };

    test('ip 방 presign + folder: 허용되고 기록된다', async () => {
        const res = await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'a.png', contentType: 'image/png', socketId, folder });
        expect(res.status).toBe(200);
        const body = await readJson(res);
        expect(getFolderOf(ipRoomId, body.fileName)).toMatchObject({ id: 'folder-abc1', path: ['photos', '2026'] });
    });

    test('배치 presign: 파일별 folder, 없는 파일은 기록하지 않는다', async () => {
        const res = await post('/api/r2/presigned-urls', {
            roomId: ipRoomId, socketId,
            files: [
                { fileName: 'b1.txt', contentType: 'text/plain', folder },
                { fileName: 'b2.txt', contentType: 'text/plain' },
            ],
        });
        expect(res.status).toBe(200);
        const body = await readJson(res);
        expect(getFolderOf(ipRoomId, body.files[0].fileName)).toBeDefined();
        expect(getFolderOf(ipRoomId, body.files[1].fileName)).toBeUndefined();
    });

    test('목록(GET files)에 folder가 붙고, 파일 삭제 시 정리된다', async () => {
        const res = await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'l.txt', contentType: 'text/plain', socketId, folder });
        const { fileName } = await readJson(res);
        const r2 = getR2Service();
        jest.spyOn(r2, 'loadFiles').mockResolvedValue({
            files: [{ name: fileName, size: 1, lastModified: '2026-01-01T00:00:00.000Z', url: 'u' }, { name: 'other.txt', size: 1, lastModified: '2025-01-01T00:00:00.000Z', url: 'u' }],
        } as never);
        jest.spyOn(r2, 'listLockedFiles').mockResolvedValue([]);
        jest.spyOn(r2, 'deleteFile').mockResolvedValue(undefined as never);
        try {
            const body = await list();
            const withFolder = body.files.find((f: { name: string }) => f.name === fileName);
            expect(withFolder.folder).toEqual({ id: 'folder-abc1', path: ['photos', '2026'], root: '', status: 'offline' });
            expect(body.files.find((f: { name: string }) => f.name === 'other.txt').folder).toBeUndefined();

            const del = await fetch(`${baseUrl}/api/r2/files/${ipRoomId}/${fileName}`, { method: 'DELETE', headers: auth });
            expect(del.status).toBe(200);
            expect(getFolderOf(ipRoomId, fileName)).toBeUndefined();
        } finally {
            jest.restoreAllMocks();
        }
    });

    test('global 방은 400 FOLDER_SCOPE', async () => {
        const g = { 'X-Room-Token': issueRoomToken('room-shared') };
        const res = await fetch(`${baseUrl}/api/r2/presigned-url`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', ...g },
            body: JSON.stringify({ roomId: 'room-shared', fileName: 'a.txt', contentType: 'text/plain', socketId, folder }),
        });
        expect(res.status).toBe(400);
        expect((await readJson(res)).code).toBe('FOLDER_SCOPE');
    });

    test('다른 ip 방(내 소켓의 방이 아님)은 400 FOLDER_SCOPE', async () => {
        const other = 'room-aaaaaaaaaaaa';
        const res = await fetch(`${baseUrl}/api/r2/presigned-url`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Room-Token': issueRoomToken(other) },
            body: JSON.stringify({ roomId: other, fileName: 'a.txt', contentType: 'text/plain', socketId, folder }),
        });
        expect(res.status).toBe(400);
        expect((await readJson(res)).code).toBe('FOLDER_SCOPE');
    });

    test('prv- 방은 400 (일반 업로드 경로가 비공개 방을 먼저 거부한다)', async () => {
        const prv = 'prv-g-' + 'a'.repeat(24);
        const res = await fetch(`${baseUrl}/api/r2/presigned-url`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomId: prv, fileName: 'a.txt', contentType: 'text/plain', socketId, folder }),
        });
        expect(res.status).toBe(400);
    });

    test('잘못된 path는 400 INVALID_FOLDER', async () => {
        for (const bad of [{ id: 'folder-abc1', path: ['..'] }, { id: 'x', path: ['a'] }, { id: 'folder-abc1', path: [] }]) {
            const res = await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'a.txt', contentType: 'text/plain', socketId, folder: bad });
            expect(res.status).toBe(400);
            expect((await readJson(res)).code).toBe('INVALID_FOLDER');
        }
    });

    test('folder가 없는 요청은 기존과 같고 기록도 없다', async () => {
        const res = await post('/api/r2/presigned-url', { roomId: ipRoomId, fileName: 'plain.txt', contentType: 'text/plain', socketId });
        expect(res.status).toBe(200);
        const body = await readJson(res);
        expect(Object.keys(body).sort()).toEqual(expect.arrayContaining(['fileName', 'uploadUrl', 'fileUrl']));
        expect(getFolderOf(ipRoomId, body.fileName)).toBeUndefined();
    });

    test('직접 업로드(multipart form)의 folder 필드는 JSON 문자열: 잘못되면 400', async () => {
        const form = new FormData();
        form.append('roomId', ipRoomId);
        form.append('socketId', socketId);
        form.append('folder', '{not json');
        form.append('file', new Blob(['hi'], { type: 'text/plain' }), 'u.txt');
        const res = await fetch(`${baseUrl}/api/r2/upload`, { method: 'POST', headers: auth, body: form });
        expect(res.status).toBe(400);
        expect((await readJson(res)).code).toBe('INVALID_FOLDER');
    });

    test('멀티파트 create에서도 ip 방이 아니면 FOLDER_SCOPE', async () => {
        const res = await fetch(`${baseUrl}/api/r2/multipart/create`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Room-Token': issueRoomToken('room-shared') },
            body: JSON.stringify({ roomId: 'room-shared', fileName: 'big.bin', contentType: 'application/octet-stream', size: 200 * 1024 * 1024, socketId, folder }),
        });
        expect(res.status).toBe(400);
        expect((await readJson(res)).code).toBe('FOLDER_SCOPE');
    });
});
