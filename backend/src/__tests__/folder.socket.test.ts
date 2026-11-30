import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { resetFolders } from '../utils/folderStore';

type Client = ReturnType<typeof ioClient>;

describe('Socket.IO - 폴더 공유 등록/상태', () => {
    let port: number;
    const clients: Client[] = [];
    const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

    beforeAll((done) => {
        httpServer.listen(0, () => {
            port = (httpServer.address() as AddressInfo).port;
            done();
        });
    });
    afterAll((done) => { httpServer.close(() => done()); });
    afterEach(async () => {
        clients.forEach((c) => c.connected && c.disconnect());
        clients.length = 0;
        resetFolders();
        await wait(80);
    });

    const connect = (ip: string): Promise<{ c: Client; ipRoomId: string; globalRoomId: string }> =>
        new Promise((resolve) => {
            const c = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'],
                extraHeaders: { 'x-forwarded-for': ip },
                auth: { roster: 2 },
            });
            clients.push(c);
            c.on('registered', (p: { ipRoomId: string; globalRoomId: string }) => resolve({ c, ipRoomId: p.ipRoomId, globalRoomId: p.globalRoomId }));
        });

    const register = (c: Client, payload: unknown) =>
        new Promise<{ success: boolean }>((resolve) => c.emit('folder-register', payload, resolve));

    test('등록하면 같은 방이 live를, 끊으면 offline을 받는다', async () => {
        const a = await connect('198.51.100.81');
        const b = await connect('198.51.100.81');
        const statuses: Array<{ type: string; folderId: string; status: string }> = [];
        b.c.on('message', (m: { type?: string }) => { if (m?.type === 'folder-status') statuses.push(m as never); });

        const res = await register(a.c, { roomId: a.ipRoomId, folderId: 'folder-xyz9', root: 'MyDocs' });
        expect(res).toEqual({ success: true });
        await wait();
        expect(statuses).toEqual([{ type: 'folder-status', folderId: 'folder-xyz9', status: 'live' }]);

        a.c.disconnect();
        await wait(300);
        expect(statuses[1]).toEqual({ type: 'folder-status', folderId: 'folder-xyz9', status: 'offline' });
    });

    test('folder-unregister: 주인만 offline으로 바꿀 수 있고 같은 방이 offline을 받는다', async () => {
        const a = await connect('198.51.100.83');
        const b = await connect('198.51.100.83');
        const statuses: Array<{ status: string }> = [];
        b.c.on('message', (m: { type?: string }) => { if (m?.type === 'folder-status') statuses.push(m as never); });
        await register(a.c, { roomId: a.ipRoomId, folderId: 'folder-old1', root: 'Old' });
        const unreg = (c: Client, payload: unknown) => new Promise<{ success: boolean }>((resolve) => c.emit('folder-unregister', payload, resolve));
        expect(await unreg(b.c, { roomId: a.ipRoomId, folderId: 'folder-old1' })).toEqual({ success: false });
        expect(await unreg(a.c, { roomId: a.ipRoomId, folderId: 'folder-old1' })).toEqual({ success: true });
        await wait();
        expect(statuses.map((x) => x.status)).toEqual(['live', 'offline']);
        expect(await unreg(a.c, { roomId: a.ipRoomId, folderId: 'folder-old1' })).toEqual({ success: false });
    });

    test('global 방·남의 방·잘못된 입력은 거부된다', async () => {
        const a = await connect('198.51.100.82');
        expect(await register(a.c, { roomId: a.globalRoomId, folderId: 'folder-xyz9', root: 'x' })).toEqual({ success: false });
        expect(await register(a.c, { roomId: 'room-aaaaaaaaaaaa', folderId: 'folder-xyz9', root: 'x' })).toEqual({ success: false });
        expect(await register(a.c, { roomId: a.ipRoomId, folderId: 'x', root: 'x' })).toEqual({ success: false });
        expect(await register(a.c, { roomId: a.ipRoomId, folderId: 'folder-xyz9', root: 'a/b' })).toEqual({ success: false });
    });

    test('file-uploaded 메시지의 folder 필드는 그대로 중계된다', async () => {
        const a = await connect('198.51.100.83');
        const b = await connect('198.51.100.83');
        const got = new Promise<{ folder?: unknown }>((resolve) => b.c.on("message", (m: { type?: string; folder?: unknown }) => { if (m?.type === "file-uploaded") resolve(m); }));
        const folder = { id: 'folder-xyz9', path: ['a', 'b'] };
        a.c.emit('publish', { type: 'file-uploaded', fileName: 'f.txt', folder }, 'ip', () => undefined);
        expect((await got).folder).toEqual(folder);
    });
});
