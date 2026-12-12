import { httpServer } from '../server';
import ioClient from 'socket.io-client';
import { AddressInfo } from 'net';

type Client = ReturnType<typeof ioClient>;

describe('Socket.IO - 그룹 방 특정 기기 초대 (group:invite-*)', () => {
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
        clients.forEach((c) => c.connected && c.disconnect());
        clients.length = 0;
        setTimeout(done, 50);
    });

    let ipCounter = 120;
    const freshIp = () => `203.0.113.${(++ipCounter % 250) + 1}`;
    const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
    const connect = (): Promise<Client> =>
        new Promise((resolve) => {
            const c = (ioClient as unknown as (url: string, opts: Record<string, unknown>) => Client)(`http://localhost:${port}`, {
                transports: ['polling'],
                extraHeaders: { 'x-forwarded-for': freshIp() },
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
    const idOf = (c: Client) => (c as unknown as { id: string }).id;
    const EV = ['group:invite-request', 'group:invite-accepted', 'group:invite-ended', 'group:invite-payload'];
    const ENC = { epk: 'E'.repeat(87), iv: 'I'.repeat(16), ct: 'C'.repeat(200) };

    test('초대 → 수락(공개키 전달) → 초대자가 암호문 전달 → 대상은 암호문 그대로 받는다 (서버는 열쇠를 보지 못한다)', async () => {
        const A = await connect();
        const B = await connect();
        const a = collect(A, EV);
        const b = collect(B, EV);
        const { roomId } = await ask(A, 'private:create');

        const sent = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B), roomName: '우리 집' });
        expect(sent.ok).toBe(true);
        expect(sent.expiresAt).toBeGreaterThan(Date.now() + 50_000);
        await wait();
        expect(b['group:invite-request']).toHaveLength(1);
        const req = b['group:invite-request'][0];
        expect(req.inviteId).toBe(sent.inviteId);
        expect(req.roomId).toBe(roomId);
        expect(req.roomName).toBe('우리 집');
        expect(req.from.socketId).toBe(idOf(A));
        expect(req.from.identity).toBeTruthy();

        const resp = await ask(B, 'group:invite-respond', { inviteId: sent.inviteId, accept: true, pk: 'PUBKEY' });
        expect(resp.ok).toBe(true);
        await wait();
        expect(a['group:invite-accepted']).toEqual([{ inviteId: sent.inviteId, roomId, pk: 'PUBKEY' }]);

        const del = await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC });
        expect(del.ok).toBe(true);
        await wait();
        expect(b['group:invite-payload']).toEqual([{ inviteId: sent.inviteId, roomId, payload: ENC }]);
        // 한 번만
        expect((await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC })).code).toBe('INVITE_NOT_FOUND');
    });

    test('거절하면 초대자에게 declined, 곧바로 다시 보내면 COOLDOWN', async () => {
        const A = await connect();
        const B = await connect();
        const a = collect(A, EV);
        const { roomId } = await ask(A, 'private:create');
        const sent = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) });
        expect((await ask(B, 'group:invite-respond', { inviteId: sent.inviteId, accept: false })).ok).toBe(true);
        await wait();
        expect(a['group:invite-ended']).toEqual([{ inviteId: sent.inviteId, reason: 'declined' }]);
        const again = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) });
        expect(again).toEqual({ ok: false, code: 'COOLDOWN' });
    });

    test('같은 대상에게 진행 중인 요청이 있으면 DUPLICATE', async () => {
        const A = await connect();
        const B = await connect();
        const { roomId } = await ask(A, 'private:create');
        expect((await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) })).ok).toBe(true);
        expect(await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) })).toEqual({ ok: false, code: 'DUPLICATE' });
    });

    test('방 멤버가 아니면 보낼 수 없다 (NOT_ALLOWED), 방 ID 형식이 틀리면 INVALID_PAYLOAD', async () => {
        const A = await connect();
        const B = await connect();
        const C = await connect();
        const { roomId } = await ask(A, 'private:create');
        expect(await ask(B, 'group:invite-device', { roomId, targetSocketId: idOf(C) })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
        expect((await ask(A, 'group:invite-device', { roomId: 'prv-xyz', targetSocketId: idOf(C) })).code).toBe('INVALID_PAYLOAD');
        expect((await ask(A, 'group:invite-device', { roomId })).code).toBe('INVALID_PAYLOAD');
    });

    test('없는 대상 / 자기 자신 / 이미 그 방에 있는 대상', async () => {
        const A = await connect();
        const B = await connect();
        const { roomId } = await ask(A, 'private:create');
        expect((await ask(A, 'group:invite-device', { roomId, targetSocketId: 'nobody' })).code).toBe('TARGET_NOT_FOUND');
        expect((await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(A) })).code).toBe('SELF');
        const inv = await ask(A, 'private:invite', { roomId });
        await ask(B, 'private:join', { tickets: [inv.ticket] });
        expect((await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) })).code).toBe('ALREADY_IN');
    });

    test('방이 가득 차면 FULL', async () => {
        process.env.PRIVATE_GROUP_MAX_MEMBERS = '1';
        const A = await connect();
        const B = await connect();
        const { roomId } = await ask(A, 'private:create');
        expect((await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) })).code).toBe('FULL');
    });

    test('응답은 대상만: 다른 소켓의 응답·전달은 거부, 수락에는 공개키가 필요', async () => {
        const A = await connect();
        const B = await connect();
        const C = await connect();
        const { roomId } = await ask(A, 'private:create');
        const sent = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) });
        expect((await ask(C, 'group:invite-respond', { inviteId: sent.inviteId, accept: true, pk: 'x' })).code).toBe('INVITE_NOT_FOUND');
        expect((await ask(B, 'group:invite-respond', { inviteId: sent.inviteId, accept: true })).code).toBe('INVALID_PAYLOAD');
        expect((await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC })).code).toBe('INVITE_NOT_FOUND'); // 수락 전
        await ask(B, 'group:invite-respond', { inviteId: sent.inviteId, accept: true, pk: 'PK' });
        expect((await ask(B, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC })).code).toBe('INVITE_NOT_FOUND'); // 대상은 전달 불가
        expect((await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: { ...ENC, ct: 'C'.repeat(3000) } })).code).toBe('INVALID_PAYLOAD');
        expect((await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC })).ok).toBe(true);
    });

    test('취소하면 상대에게 cancelled, 소켓이 끊기면 peer-left', async () => {
        const A = await connect();
        const B = await connect();
        const C = await connect();
        const b = collect(B, EV);
        const c = collect(C, EV);
        const { roomId } = await ask(A, 'private:create');
        const s1 = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) });
        expect((await ask(A, 'group:invite-cancel', { inviteId: s1.inviteId })).ok).toBe(true);
        const s2 = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(C) });
        A.disconnect();
        await wait(250);
        expect(b['group:invite-ended']).toEqual([{ inviteId: s1.inviteId, reason: 'cancelled' }]);
        expect(c['group:invite-ended']).toEqual([{ inviteId: s2.inviteId, reason: 'peer-left' }]);
    });

    test('초대자가 방을 나간 뒤에는 전달하지 못한다 (NOT_ALLOWED) 그리고 대상에게 cancelled', async () => {
        const A = await connect();
        const B = await connect();
        const b = collect(B, EV);
        const { roomId } = await ask(A, 'private:create');
        const sent = await ask(A, 'group:invite-device', { roomId, targetSocketId: idOf(B) });
        await ask(B, 'group:invite-respond', { inviteId: sent.inviteId, accept: true, pk: 'PK' });
        await ask(A, 'private:leave', { roomId });
        const del = await ask(A, 'group:invite-deliver', { inviteId: sent.inviteId, payload: ENC });
        expect(del.code).toBe('NOT_ALLOWED');
        await wait();
        expect(b['group:invite-payload']).toEqual([]);
        expect(b['group:invite-ended'].pop()).toEqual({ inviteId: sent.inviteId, reason: 'cancelled' });
    });

    test('요청 빈도 제한: 짧은 시간에 너무 많이 보내면 RATE_LIMITED', async () => {
        const A = await connect();
        const { roomId } = await ask(A, 'private:create');
        const codes: string[] = [];
        for (let i = 0; i < 40; i++) codes.push((await ask(A, 'group:invite-device', { roomId, targetSocketId: `x${i}` })).code);
        expect(codes).toContain('RATE_LIMITED');
    });
});
