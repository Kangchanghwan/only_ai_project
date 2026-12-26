import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';
import { recordUploader, resetUploaders, Sender } from '../utils/uploaderStore';
import { RECEIVED_BUCKET_CAPACITY, RECEIVED_MAX_FILES } from '../handlers/receivedHandler';

type Client = ReturnType<typeof ioClient>;
type Identity = NonNullable<Sender['identity']>;
interface Conn { c: Client; ipRoomId: string; globalRoomId: string; identity: Identity; got: Array<{ roomId: string; fileNames: string[]; from: Sender }> }

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('Socket.IO - 받음 알림', () => {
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
        resetUploaders();
        await wait(80);
    });

    const connect = (ip: string): Promise<Conn> =>
        new Promise((resolve) => {
            const c = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'], extraHeaders: { 'x-forwarded-for': ip, 'user-agent': UA }, auth: { roster: 2 },
            });
            clients.push(c);
            const got: Conn['got'] = [];
            c.on('file-received', (p: Conn['got'][number]) => got.push(p));
            c.on('registered', (p: { ipRoomId: string; globalRoomId: string; identity: Identity }) => resolve({ c, ...p, got }));
        });
    const uploaded = (a: Conn, name = 'a.jpg', roomId = a.ipRoomId, socketId = a.c.id as string) =>
        recordUploader(roomId, name, { socketId, identity: a.identity, deviceLabel: 'mac', browser: 'Chrome' });

    test('보낸 기기에만 가고, 같은 방의 다른 기기는 모른다', async () => {
        const [a, b, other] = [await connect('198.51.100.91'), await connect('198.51.100.91'), await connect('198.51.100.91')];
        uploaded(a);
        b.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['a.jpg'] });
        await wait();
        expect(a.got).toHaveLength(1);
        expect(a.got[0]).toMatchObject({ roomId: a.ipRoomId, fileNames: ['a.jpg'], from: { socketId: b.c.id, identity: b.identity } });
        expect(b.got).toHaveLength(0);
        expect(other.got).toHaveLength(0);
    });

    test('올린 뒤 다시 연결해 소켓이 바뀌어도 이름표로 찾아간다', async () => {
        const [a, b] = [await connect('198.51.100.92'), await connect('198.51.100.92')];
        uploaded(a, 'a.jpg', a.ipRoomId, 'old-socket-id');
        b.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['a.jpg'] });
        await wait();
        expect(a.got).toHaveLength(1);
    });

    test('다른 방·전체 공유·모르는 파일·내 파일·이상한 값은 무시한다', async () => {
        const [a, b, outsider] = [await connect('198.51.100.93'), await connect('198.51.100.93'), await connect('203.0.113.77')];
        uploaded(a);
        uploaded(a, 'g.jpg', a.globalRoomId);
        outsider.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['a.jpg'] });
        b.c.emit('file-received', { roomId: a.globalRoomId, fileNames: ['g.jpg'] });
        b.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['none.jpg'] });
        a.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['a.jpg'] });
        for (const bad of [null, 'x', {}, { roomId: 1, fileNames: ['a.jpg'] }, { roomId: a.ipRoomId, fileNames: 'a.jpg' }, { roomId: a.ipRoomId, fileNames: [1, null, {}] },
            { roomId: a.ipRoomId, fileNames: Array(RECEIVED_MAX_FILES + 1).fill('a.jpg') }]) b.c.emit('file-received', bad);
        await wait();
        expect(a.got).toHaveLength(0);
    });

    test('여러 개를 한 번에 받으면 한 통으로 온다', async () => {
        const [a, b] = [await connect('198.51.100.94'), await connect('198.51.100.94')];
        uploaded(a, '1.jpg');
        uploaded(a, '2.jpg');
        b.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['1.jpg', '2.jpg', '2.jpg'] });
        await wait();
        expect(a.got.map((g) => g.fileNames)).toEqual([['1.jpg', '2.jpg']]);
    });

    test('너무 자주 보내면 버린다', async () => {
        const [a, b] = [await connect('198.51.100.95'), await connect('198.51.100.95')];
        uploaded(a);
        for (let i = 0; i < RECEIVED_BUCKET_CAPACITY * 3; i++) b.c.emit('file-received', { roomId: a.ipRoomId, fileNames: ['a.jpg'] });
        await wait(300);
        expect(a.got.length).toBeGreaterThanOrEqual(RECEIVED_BUCKET_CAPACITY);
        expect(a.got.length).toBeLessThan(RECEIVED_BUCKET_CAPACITY + 5);
    });
});
