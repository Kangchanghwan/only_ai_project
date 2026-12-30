import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { getTextQueue } from '../utils/textQueue';
import { INITIAL_FILES_LIMIT, INITIAL_TEXTS_MAX_BYTES } from '../handlers/initialLists';
import * as r2 from '../services/r2Service';

type Client = ReturnType<typeof ioClient>;
const FILE = { name: '1-a.png', url: 'https://r2/1-a.png', size: 3, lastModified: '2026-12-30T00:00:00.000Z' };

describe('접속 직후의 첫 목록 (initial-lists)', () => {
    let port: number;
    const clients: Client[] = [];
    const loadFiles = jest.fn();
    let ipCounter = 0;
    const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

    beforeAll((done) => { httpServer.listen(0, () => { port = (httpServer.address() as AddressInfo).port; done(); }); });
    afterAll((done) => { httpServer.close(() => done()); });
    beforeEach(() => {
        getTextQueue().reset();
        loadFiles.mockReset().mockResolvedValue({ files: [FILE], nextToken: undefined });
        jest.spyOn(r2, 'getR2Service').mockReturnValue({ loadFiles, listLockedFiles: async () => [] } as unknown as ReturnType<typeof r2.getR2Service>);
    });
    afterEach(async () => {
        clients.forEach((c) => c.disconnect());
        clients.length = 0;
        await wait(50);
        jest.restoreAllMocks();
    });

    const connect = (auth: object, { ip = `198.51.100.${++ipCounter}`, transports = ['websocket'] } = {}) =>
        new Promise<{ c: Client; reg: any; lists: any[]; order: string[]; ip: string }>((resolve) => {
            const c = (ioClient as unknown as (url: string, opts: object) => Client)(`http://localhost:${port}`, {
                transports, extraHeaders: { 'x-forwarded-for': ip }, forceNew: true, auth,
            });
            clients.push(c);
            const lists: any[] = [];
            const order: string[] = [];
            c.on('initial-lists', (p: any, ack: () => void) => { lists.push(p); order.push(p.texts ? 'texts' : 'files'); ack(); });
            c.on('registered', (reg: any) => { order.push('registered'); resolve({ c, reg, lists, order, ip }); });
        });
    const publish = (c: Client, msg: object, target: string) =>
        new Promise<any>((resolve, reject) => c.emit('publish', msg, target, (e: unknown, r: unknown) => (e ? reject(e) : resolve(r))));

    test('요청한 클라이언트는 registered 뒤에 텍스트와 보고 있는 방의 파일 목록을 받는다', async () => {
        const a = await connect({});
        await publish(a.c, { type: 'text-shared', textId: 'text-1', content: '안녕', timestamp: Date.now() }, 'ip');
        const b = await connect({ lists: { files: 'ip' } }, { ip: a.ip });
        await wait();
        expect(b.reg.lists).toEqual({ texts: [b.reg.ipRoomId, b.reg.globalRoomId], files: { roomId: b.reg.ipRoomId, limit: INITIAL_FILES_LIMIT } });
        expect(b.order).toEqual(['registered', 'texts', 'files']);
        expect(b.lists[0].texts[b.reg.ipRoomId]).toEqual([expect.objectContaining({ textId: 'text-1', content: '안녕' })]);
        expect(b.lists[0].texts[b.reg.globalRoomId]).toEqual([]);
        expect(b.lists[1].files).toEqual({ roomId: b.reg.ipRoomId, body: expect.objectContaining({ files: [FILE] }) });
        expect(loadFiles).toHaveBeenCalledWith(b.reg.ipRoomId, { limit: INITIAL_FILES_LIMIT, continuationToken: undefined });
    });

    test('요청하지 않은 클라이언트(구버전·CLI)와 폴링 연결은 예고도 목록도 받지 않는다', async () => {
        const old = await connect({});
        const polling = await connect({ lists: { files: 'ip' } }, { transports: ['polling'] });
        await wait();
        for (const x of [old, polling]) {
            expect(x.reg.lists).toBeUndefined();
            expect(x.lists).toEqual([]);
        }
        expect(loadFiles).not.toHaveBeenCalled();
    });

    test('다른 방을 보고 있으면(1:1 등) 파일 목록은 예고하지 않는다', async () => {
        const a = await connect({ lists: { files: 'prv-someone-else' } });
        await wait();
        expect(a.reg.lists.files).toBeUndefined();
        expect(loadFiles).not.toHaveBeenCalled();
    });

    test('파일 목록이 늦어도 입장은 바로 되고, 실패하면 null을 보내 REST로 넘긴다', async () => {
        let fail: (e: Error) => void = () => undefined;
        loadFiles.mockReturnValue(new Promise((_r, reject) => { fail = reject; }));
        const a = await connect({ lists: { files: 'global' } });
        await wait();
        expect(a.order).toEqual(['registered', 'texts']);
        fail(new Error('r2 down'));
        await wait();
        expect(a.lists[1]).toEqual({ files: { roomId: a.reg.globalRoomId, body: null } });
    });

    test('텍스트가 상한보다 크면 그 방은 예고하지 않는다', async () => {
        const a = await connect({});
        await publish(a.c, { type: 'text-shared', textId: 'big-1', content: 'x'.repeat(INITIAL_TEXTS_MAX_BYTES), timestamp: Date.now() }, 'ip');
        const b = await connect({ lists: {} }, { ip: a.ip });
        await wait();
        expect(b.reg.lists).toEqual({ texts: [b.reg.globalRoomId] });
        expect(Object.keys(b.lists[0].texts)).toEqual([b.reg.globalRoomId]);
    });

    test('연결이 복구될 때 옛 첫 목록을 다시 보내지 않는다', async () => {
        const a = await connect({ lists: { files: 'ip' } });
        await wait();
        const count = a.lists.length;
        // 복구에는 저장된 패킷의 offset이 있어야 한다
        await publish(a.c, { type: 'text-shared', textId: 'text-2', content: '하나', timestamp: Date.now() }, 'ip');
        await wait();
        const recovered = new Promise<boolean>((resolve) => a.c.once('connect', () => resolve((a.c as unknown as { recovered: boolean }).recovered)));
        (a.c as any).io.engine.close();
        expect(await recovered).toBe(true);
        await wait();
        expect(a.lists.length).toBe(count);
    });
});
