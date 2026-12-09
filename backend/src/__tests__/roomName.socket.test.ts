import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';

type Client = ReturnType<typeof ioClient>;

describe('Socket.IO - 방 이름(암호문)', () => {
  let port: number;
  const clients: Client[] = [];

  beforeAll((done) => {
    httpServer.listen(0, () => {
      port = (httpServer.address() as AddressInfo).port;
      done();
    });
  });
  afterAll((done) => {
    httpServer.close(() => done());
  });
  afterEach((done) => {
    delete process.env.PRIVATE_GROUP_MAX_MEMBERS;
    delete process.env.PRIVATE_INVITE_TTL_SEC;
    clients.forEach((c) => c.connected && c.disconnect());
    clients.length = 0;
    setTimeout(done, 50);
  });

  let ipCounter = 40;
  const freshIp = () => `198.51.100.${(++ipCounter % 250) + 1}`;
  const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

  const connect = (ip: string = freshIp()): Promise<Client> =>
    new Promise((resolve) => {
      const c = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
        transports: ['polling'],
        extraHeaders: { 'x-forwarded-for': ip },
      });
      clients.push(c);
      c.on('registered', () => resolve(c));
    });
  const ask = (c: Client, event: string, payload?: unknown): Promise<any> =>
    new Promise((r) => (payload === undefined ? c.emit(event, r) : c.emit(event, payload, r)));
  const collect = (c: Client, events: string[]) => {
    const got: Record<string, any[]> = {};
    for (const e of events) {
      got[e] = [];
      c.on(e, (p: any) => got[e].push(p));
    }
    return got;
  };

  const enc = (ct: string) => ({ v: 1, iv: 'AAAAAAAAAAAAAAAA', ct });

  test('이름 암호문을 저장·중계하고 늦게 들어온 기기는 입장 응답으로 받는다', async () => {
    const A = await connect();
    const B = await connect();
    const C = await connect();
    const a = collect(A, ['room-name']);
    const b = collect(B, ['room-name']);
    const { roomId } = await ask(A, 'private:create');
    const inv = await ask(A, 'private:invite', { roomId });
    const joinB = await ask(B, 'private:join', { tickets: [inv.ticket] });
    expect(joinB.rooms[0].name).toBeUndefined();

    const r1 = await ask(A, 'private:rename', { roomId, enc: enc('first_ct') });
    expect(r1.ok).toBe(true);
    await wait();
    expect(a['room-name'].pop().name.enc.ct).toBe('first_ct');
    expect(b['room-name'].pop().name.enc.ct).toBe('first_ct');

    const r2 = await ask(B, 'private:rename', { roomId, enc: enc('second_ct') });
    expect(r2.at).toBeGreaterThan(r1.at);

    const inv2 = await ask(A, 'private:invite', { roomId });
    const joinC = await ask(C, 'private:join', { tickets: [inv2.ticket] });
    expect(joinC.rooms[0].name.enc.ct).toBe('second_ct');
    expect(joinC.rooms[0].name.at).toBe(r2.at);
  });

  test('방 구성원이 아니거나 형식이 틀리면 거절, 더 오래된 다시 올리기는 무시', async () => {
    const A = await connect();
    const B = await connect();
    const { roomId } = await ask(A, 'private:create');
    expect((await ask(B, 'private:rename', { roomId, enc: enc('x') })).code).toBe('NOT_MEMBER');
    expect((await ask(A, 'private:rename', { roomId, enc: { v: 1, iv: 'a', ct: '한글 평문' } })).code).toBe('INVALID_PAYLOAD');
    expect((await ask(A, 'private:rename', { roomId, enc: { v: 2, iv: 'a', ct: 'b' } })).code).toBe('INVALID_PAYLOAD');
    expect((await ask(A, 'private:rename', { roomId: 'ip', enc: enc('x') })).code).toBe('NOT_MEMBER');
    const ok = await ask(A, 'private:rename', { roomId, enc: enc('new_ct') });
    const stale = await ask(A, 'private:rename', { roomId, enc: enc('old_ct'), at: ok.at - 1000 });
    expect(stale.stale).toBe(true);
    const C = await connect();
    const inv = await ask(A, 'private:invite', { roomId });
    expect((await ask(C, 'private:join', { tickets: [inv.ticket] })).rooms[0].name.enc.ct).toBe('new_ct');
  });
});
