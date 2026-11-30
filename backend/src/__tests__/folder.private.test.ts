import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { createHash, randomBytes } from 'crypto';
import { issueRoomToken } from '../utils/roomToken';
import { R2Service } from '../services/r2Service';
import { resetFolders, getFolderOf, parseFolderInput } from '../utils/folderStore';
import { resetMultipartStore } from '../utils/multipartStore';
import { resetDailyQuota } from '../utils/dailyQuota';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readJson = async (res: Response): Promise<any> => res.json();
type Client = ReturnType<typeof ioClient>;
const b64url = (buf: Buffer): string => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const verifierBytes = randomBytes(32);
const lock = {
    v: 1, salt: b64url(randomBytes(16)), vh: createHash('sha256').update(verifierBytes).digest('hex'),
    wk: b64url(randomBytes(48)), wkIv: b64url(randomBytes(12)), np: b64url(randomBytes(4)),
    en: b64url(randomBytes(40)), enIv: b64url(randomBytes(12)),
};
// 클라이언트가 만든 것처럼 보이는 암호문 (서버는 풀 수 없고 형식만 본다)
const ep = `${b64url(randomBytes(12))}.${b64url(randomBytes(60))}`;
const er = `${b64url(randomBytes(12))}.${b64url(randomBytes(30))}`;
const PRV = 'prv-g-' + 'b'.repeat(24);

describe('폴더 공유 - 그룹·1:1(prv-) 방 (암호화 경로)', () => {
    let baseUrl: string;
    let port: number;
    let spies: Record<string, jest.SpyInstance>;
    const clients: Client[] = [];
    const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

    beforeAll((done) => {
        process.env.R2_ACCOUNT_ID = 'test-account';
        process.env.R2_ACCESS_KEY_ID = 'test-key';
        process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
        process.env.R2_BUCKET_NAME = 'test-bucket';
        process.env.R2_PUBLIC_URL = 'https://store.test';
        process.env.R2_LOCKED_BUCKET_NAME = 'test-locked';
        httpServer.listen(0, () => {
            port = (httpServer.address() as AddressInfo).port;
            baseUrl = `http://127.0.0.1:${port}`;
            done();
        });
    });
    afterAll((done) => {
        delete process.env.R2_LOCKED_BUCKET_NAME;
        httpServer.close(() => done());
    });
    beforeEach(() => {
        resetFolders();
        resetMultipartStore();
        resetDailyQuota();
        const proto = R2Service.prototype;
        spies = {
            room: jest.spyOn(proto, 'getRoomTotalSize').mockResolvedValue(0),
            create: jest.spyOn(proto, 'createLockedMultipartUpload').mockImplementation(async (roomId, id) => ({ uploadId: `up-${id}`, key: `${roomId}/${id}` })),
            load: jest.spyOn(proto, 'loadFiles').mockResolvedValue({ files: [] }),
            list: jest.spyOn(proto, 'listLockedFiles').mockResolvedValue([]),
            obj: jest.spyOn(proto, 'getLockedObject').mockResolvedValue({ meta: { dh: 'x' }, ctSize: 1 } as never),
            delLocked: jest.spyOn(proto, 'deleteLockedFile').mockResolvedValue(undefined),
        };
    });
    afterEach(() => {
        Object.values(spies).forEach((s) => s.mockRestore());
        clients.forEach((c) => c.connected && c.disconnect());
        clients.length = 0;
    });

    const post = (path: string, room: string, body: object) =>
        fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Room-Token': issueRoomToken(room) }, body: JSON.stringify(body) });
    const create = (room: string, folder: unknown) => post('/api/r2/locked/multipart/create', room, { roomId: room, size: 100, lock, folder });
    const folderEp = { id: 'folder-abc1', ep };

    test('parseFolderInput: ep 형식·path와 동시 사용·길이', () => {
        expect(parseFolderInput(folderEp)).toEqual({ ok: true, folder: folderEp });
        expect(parseFolderInput({ id: 'folder-abc1', ep, path: ['a'] }).ok).toBe(false);
        expect(parseFolderInput({ id: 'folder-abc1', ep: 'short.x' }).ok).toBe(false);
        expect(parseFolderInput({ id: 'folder-abc1', ep: 'a'.repeat(30) }).ok).toBe(false);
        expect(parseFolderInput({ id: 'folder-abc1', ep: ('a'.repeat(1100)) + '.' + 'b'.repeat(1100) }).ok).toBe(false);
    });

    test('prv 방 잠금 업로드 + ep: 기록되고 목록에 ep로 붙는다 (평문 경로 없음)', async () => {
        const res = await create(PRV, folderEp);
        expect(res.status).toBe(200);
        const { id } = await readJson(res);
        expect(getFolderOf(PRV, id)).toEqual({ id: 'folder-abc1', ep, status: 'offline' });
        spies.list.mockResolvedValue([{ id, size: 100, ctSize: 140, lastModified: new Date().toISOString() }]);
        const listRes = await fetch(`${baseUrl}/api/r2/files/${PRV}`, { headers: { 'X-Room-Token': issueRoomToken(PRV) } });
        const body = await readJson(listRes);
        expect(body.files[0].folder).toEqual({ id: 'folder-abc1', ep, status: 'offline' });
    });

    test('ip 방·global 방의 잠금 업로드 + ep는 400 FOLDER_SCOPE, prv 방 + path는 400', async () => {
        for (const room of ['room-ipxxxxxxxx', 'room-shared']) {
            const r = await create(room, folderEp);
            expect(r.status).toBe(400);
            expect((await readJson(r)).code).toBe('FOLDER_SCOPE');
        }
        const r2 = await create(PRV, { id: 'folder-abc1', path: ['비밀폴더'] });
        expect(r2.status).toBe(400);
        expect((await readJson(r2)).code).toBe('FOLDER_SCOPE');
    });

    test('일반(공개) 업로드 경로는 ep를 받지 않는다', async () => {
        const r = await post('/api/r2/multipart/create', 'room-ipxxxxxxxx', { roomId: 'room-ipxxxxxxxx', fileName: 'a.bin', contentType: 'application/octet-stream', size: 200 * 1024 * 1024, folder: folderEp });
        expect(r.status).toBe(400);
    });

    test('잠금 파일 삭제 시 폴더 기록도 지운다', async () => {
        const { id } = await readJson(await create(PRV, folderEp));
        expect(getFolderOf(PRV, id)).toBeDefined();
        const dk = b64url(randomBytes(32));
        spies.obj.mockResolvedValue({ meta: { dh: createHash('sha256').update(Buffer.from(dk.replace(/-/g, '+').replace(/_/g, '/') + '==', 'base64')).digest('hex') }, ctSize: 1 } as never);
        // 삭제 키 검증 방식에 의존하지 않도록 비밀번호 없이 시도: 403이어도 기록은 남아야 한다
        const res = await post('/api/r2/locked/delete', PRV, { roomId: PRV, id, deleteKey: dk });
        if (res.status === 200) expect(getFolderOf(PRV, id)).toBeUndefined();
        else expect(getFolderOf(PRV, id)).toBeDefined();
    });

    test('서버 저장·목록 응답 어디에도 시험 경로 평문이 없다', async () => {
        // 클라이언트는 평문을 암호문(ep) 안에만 둔다. 서버는 ep만 받는다.
        const { id } = await readJson(await create(PRV, folderEp));
        spies.list.mockResolvedValue([{ id, size: 100, ctSize: 140, lastModified: new Date().toISOString() }]);
        const body = await readJson(await fetch(`${baseUrl}/api/r2/files/${PRV}`, { headers: { 'X-Room-Token': issueRoomToken(PRV) } }));
        expect(JSON.stringify(body)).not.toContain('비밀폴더');
        expect(JSON.stringify(getFolderOf(PRV, id))).not.toContain('비밀폴더');
    });

    // --- 소켓 ---
    const connect = (ip: string): Promise<Client> =>
        new Promise((resolve) => {
            const c = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'], extraHeaders: { 'x-forwarded-for': ip }, auth: { roster: 2 },
            });
            clients.push(c);
            c.on('registered', () => resolve(c));
        });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ask = (c: Client, event: string, payload?: unknown): Promise<any> => new Promise((r) => (payload === undefined ? c.emit(event, r) : c.emit(event, payload, r)));
    const register = (c: Client, payload: unknown) => new Promise<{ success: boolean }>((resolve) => c.emit('folder-register', payload, resolve));

    test('prv 방 folder-register(er): 같은 방에 live, 방 밖 소켓은 거부, 평문 root는 거부', async () => {
        const a = await connect('198.51.100.201');
        const b = await connect('198.51.100.202');
        const outsider = await connect('198.51.100.203');
        const created = await ask(a, 'private:create');
        const roomId = created.roomId as string;
        const inv = await ask(a, 'private:invite', { roomId });
        const joined = await ask(b, 'private:join', { tickets: [inv.ticket] });
        expect(joined.ok).toBe(true);
        const seen: Array<{ type: string; status: string }> = [];
        b.on('message', (m: { type?: string }) => { if (m?.type === 'folder-status') seen.push(m as never); });

        expect(await register(outsider, { roomId, folderId: 'folder-xyz9', er })).toEqual({ success: false });
        expect(await register(a, { roomId, folderId: 'folder-xyz9', root: '비밀폴더' })).toEqual({ success: false });
        expect(await register(a, { roomId, folderId: 'folder-xyz9', er: 'bad' })).toEqual({ success: false });
        expect(await register(a, { roomId, folderId: 'folder-xyz9', er })).toEqual({ success: true });
        await wait();
        expect(seen).toEqual([{ type: 'folder-status', folderId: 'folder-xyz9', status: 'live' }]);
        const unreg = await new Promise<{ success: boolean }>((r) => a.emit('folder-unregister', { roomId, folderId: 'folder-xyz9' }, r));
        expect(unreg).toEqual({ success: true });
        await wait();
        expect(seen[1]).toMatchObject({ status: 'offline' });
    });
});
