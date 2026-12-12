import {
    GroupInviteManager,
    GROUP_INVITE_TTL_MS,
    GROUP_INVITE_DELIVER_TTL_MS,
    GROUP_INVITE_COOLDOWN_MS,
    GROUP_INVITE_MAX_PER_INVITER,
    GROUP_INVITE_MAX_PER_TARGET,
} from '../managers/GroupInviteManager';

describe('GroupInviteManager', () => {
    let t: number;
    let m: GroupInviteManager;
    beforeEach(() => {
        t = 1_000_000;
        m = new GroupInviteManager(() => t);
    });
    const ok = (inviter: string, target: string, room = 'prv-g-a') => {
        const r = m.invite(inviter, target, room, { targetConnected: true });
        if (!r.ok) throw new Error(r.code);
        return r.invite;
    };

    test('초대: 60초 유효, 자기 자신·미접속 대상 거부', () => {
        const v = ok('A', 'B');
        expect(v.state).toBe('pending');
        expect(v.expiresAt).toBe(t + GROUP_INVITE_TTL_MS);
        expect(m.invite('A', 'A', 'r', { targetConnected: true })).toEqual({ ok: false, code: 'SELF' });
        expect(m.invite('A', 'Z', 'r', { targetConnected: false })).toEqual({ ok: false, code: 'TARGET_NOT_FOUND' });
    });

    test('같은 대상·같은 방 중복 요청은 DUPLICATE, 다른 방은 가능', () => {
        ok('A', 'B', 'prv-g-a');
        expect(m.invite('A', 'B', 'prv-g-a', { targetConnected: true })).toEqual({ ok: false, code: 'DUPLICATE' });
        expect(m.invite('A', 'B', 'prv-g-b', { targetConnected: true }).ok).toBe(true);
    });

    test('초대자당 동시 진행 상한 / 대상당 동시 수신 상한', () => {
        for (let i = 0; i < GROUP_INVITE_MAX_PER_INVITER; i++) ok('A', `T${i}`);
        expect(m.invite('A', 'TX', 'r', { targetConnected: true })).toEqual({ ok: false, code: 'TOO_MANY' });
        for (let i = 0; i < GROUP_INVITE_MAX_PER_TARGET; i++) ok(`I${i}`, 'B');
        expect(m.invite('IX', 'B', 'r', { targetConnected: true })).toEqual({ ok: false, code: 'TARGET_BUSY' });
    });

    test('거절하면 제거 + 같은 초대자→대상 쿨다운, 쿨다운이 지나면 다시 가능', () => {
        const v = ok('A', 'B');
        expect(m.respond(v.id, 'B', false)?.id).toBe(v.id);
        expect(m.get(v.id)).toBeUndefined();
        expect(m.invite('A', 'B', 'prv-g-a', { targetConnected: true })).toEqual({ ok: false, code: 'COOLDOWN' });
        t += GROUP_INVITE_COOLDOWN_MS + 1;
        expect(m.invite('A', 'B', 'prv-g-a', { targetConnected: true }).ok).toBe(true);
    });

    test('응답은 대상만, pending일 때만', () => {
        const v = ok('A', 'B');
        expect(m.respond(v.id, 'A', true, 'pk')).toBeNull();
        expect(m.respond(v.id, 'C', true, 'pk')).toBeNull();
        const acc = m.respond(v.id, 'B', true, 'pk');
        expect(acc?.state).toBe('accepted');
        expect(acc?.targetPk).toBe('pk');
        expect(acc?.expiresAt).toBe(t + GROUP_INVITE_DELIVER_TTL_MS);
        expect(m.respond(v.id, 'B', true, 'pk2')).toBeNull();
    });

    test('전달은 초대자가 accepted 상태에서 한 번만', () => {
        const v = ok('A', 'B');
        expect(m.takeForDelivery(v.id, 'A')).toBeNull(); // 아직 수락 전
        m.respond(v.id, 'B', true, 'pk');
        expect(m.takeForDelivery(v.id, 'B')).toBeNull(); // 대상은 전달할 수 없다
        expect(m.takeForDelivery(v.id, 'C')).toBeNull();
        expect(m.takeForDelivery(v.id, 'A')?.id).toBe(v.id);
        expect(m.takeForDelivery(v.id, 'A')).toBeNull();
    });

    test('만료: 대기 60초, 수락 뒤 30초', () => {
        const a = ok('A', 'B');
        const b = ok('C', 'D');
        m.respond(b.id, 'D', true, 'pk');
        t += GROUP_INVITE_DELIVER_TTL_MS + 1;
        expect(m.expireDue().map((x) => x.id)).toEqual([b.id]);
        t += GROUP_INVITE_TTL_MS;
        expect(m.expireDue().map((x) => x.id)).toEqual([a.id]);
        expect(m.size()).toBe(0);
    });

    test('취소: 멤버만, 초대자가 취소하면 쿨다운', () => {
        const v = ok('A', 'B');
        expect(m.cancel(v.id, 'C')).toBeNull();
        expect(m.cancel(v.id, 'A')?.id).toBe(v.id);
        expect(m.invite('A', 'B', 'prv-g-a', { targetConnected: true })).toEqual({ ok: false, code: 'COOLDOWN' });
        const w = ok('X', 'Y');
        expect(m.cancel(w.id, 'Y')?.id).toBe(w.id);
        expect(m.invite('X', 'Y', 'prv-g-a', { targetConnected: true }).ok).toBe(true); // 대상의 취소는 쿨다운 없음
    });

    test('소켓이 끊기면 그 소켓이 낀 초대와 쿨다운 제거', () => {
        const v = ok('A', 'B');
        expect(m.removeBySocket('B').map((x) => x.id)).toEqual([v.id]);
        expect(m.size()).toBe(0);
    });
});
