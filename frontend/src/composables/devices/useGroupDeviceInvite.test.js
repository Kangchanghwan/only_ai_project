import { describe, it, expect, vi } from 'vitest'
import { useGroupDeviceInvite } from './useGroupDeviceInvite.js'
import { b64u } from '../../utils/lockCrypto.js'

const ROOM = 'prv-g-' + 'ab12'.repeat(6)
const t = (k, p) => (p ? `${k}:${JSON.stringify(p)}` : k)
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)) }

/** 서버 흉내: 두 어댑터 사이에서 group:invite-* 를 전달한다 (페이로드 내용은 보지 않고 기록만) */
function fakeServer() {
  const handlers = { A: {}, B: {} }
  const seen = []
  const adapter = (me, other) => ({
    on: (e, fn) => { handlers[me][e] = fn; return () => { delete handlers[me][e] } },
    emit: async (e, p) => {
      seen.push([e, p])
      const to = (ev, payload) => setTimeout(() => handlers[other][ev]?.(payload), 0)
      if (e === 'group:invite-device') { to('group:invite-request', { inviteId: 'inv1', roomId: p.roomId, roomName: p.roomName, from: { socketId: me, identity: { adj: 1, animal: 1, suffix: 0 }, browser: 'chrome', os: 'mac', deviceLabel: 'mac' }, expiresAt: Date.now() + 60000 }); return { ok: true, inviteId: 'inv1', expiresAt: Date.now() + 60000 } }
      if (e === 'group:invite-respond') { if (p.accept) to('group:invite-accepted', { inviteId: p.inviteId, roomId: ROOM, pk: p.pk }); else to('group:invite-ended', { inviteId: p.inviteId, reason: 'declined' }); return { ok: true } }
      if (e === 'group:invite-deliver') { to('group:invite-payload', { inviteId: p.inviteId, roomId: ROOM, payload: p.payload }); return { ok: true } }
      if (e === 'group:invite-cancel') { to('group:invite-ended', { inviteId: p.inviteId, reason: 'cancelled' }); return { ok: true } }
      return { ok: false }
    }
  })
  return { A: adapter('A', 'B'), B: adapter('B', 'A'), seen }
}
const notifier = () => ({ showInfo: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() })

function setup() {
  const srv = fakeServer()
  const secret = new Uint8Array(32).fill(7)
  const nA = notifier(); const nB = notifier()
  const runJoin = vi.fn(async () => 'joined')
  const onRoomReady = vi.fn()
  const inviter = useGroupDeviceInvite({
    adapter: srv.A, notify: nA, t, runJoin: vi.fn(), track: vi.fn(),
    privateRooms: { rooms: [{ roomId: ROOM, name: '우리 집' }], inviteSecretFor: async () => secret },
    socket: { invitePrivate: async () => ({ ok: true, ticket: `pv1.${ROOM}.9999999999.sig` }) }
  })
  const target = useGroupDeviceInvite({
    adapter: srv.B, notify: nB, t, runJoin, onRoomReady, track: vi.fn(),
    privateRooms: { rooms: [], inviteSecretFor: async () => null }, socket: {}
  })
  return { srv, inviter, target, nA, nB, runJoin, onRoomReady, secret }
}

describe('useGroupDeviceInvite', () => {
  it('초대 → 수락 → 입장: 대상은 열쇠·입장권을 복호화해 runJoin 후 방으로 이동, 서버가 본 내용은 암호문뿐', async () => {
    const { srv, inviter, target, runJoin, onRoomReady, secret } = setup()
    const res = await inviter.invite({ socketId: 'B' }, ROOM)
    expect(res.ok).toBe(true)
    expect(inviter.states.value.B.state).toBe('pending')
    await flush()
    expect(target.incoming.value).toMatchObject({ inviteId: 'inv1', roomId: ROOM, roomName: '우리 집', state: 'asking' })
    await target.respond(true)
    expect(target.incoming.value.state).toBe('waiting')
    await flush()
    await vi.waitFor(() => expect(runJoin).toHaveBeenCalledTimes(1)) // 복호화가 느린 환경에서도 기다린다
    expect(runJoin.mock.calls[0][0]).toMatchObject({ roomId: ROOM, ticket: `pv1.${ROOM}.9999999999.sig`, name: '우리 집' })
    expect([...runJoin.mock.calls[0][0].secret]).toEqual([...secret])
    expect(onRoomReady).toHaveBeenCalledWith(ROOM)
    expect(target.incoming.value).toBeNull()
    expect(inviter.states.value.B).toBeUndefined()
    const wire = JSON.stringify(srv.seen)
    expect(wire).not.toContain(b64u(secret))
    expect(wire).not.toContain('pv1.')
  })
  it('거절하면 초대자 목록 상태가 사라지고 안내 토스트', async () => {
    const { inviter, target, nA } = setup()
    await inviter.invite({ socketId: 'B' }, ROOM)
    await flush()
    await target.respond(false)
    await flush()
    expect(target.incoming.value).toBeNull()
    expect(inviter.states.value.B).toBeUndefined()
    expect(nA.showInfo).toHaveBeenCalledWith('groupInvite.ended.declined')
  })
  it('초대자가 취소하면 받은 쪽 창이 닫힌다', async () => {
    const { inviter, target } = setup()
    await inviter.invite({ socketId: 'B' }, ROOM)
    await flush()
    await inviter.cancel('inv1')
    await flush()
    expect(inviter.states.value.B).toBeUndefined()
    expect(target.incoming.value).toBeNull()
  })
  it('시간 초과(서버 expired): 보낸 쪽은 안내 + 상태 삭제, 받은 쪽은 창이 닫힌다', async () => {
    const handlers = {}
    const mkF = (n) => useGroupDeviceInvite({ adapter: { on: (e, fn) => { handlers[e] = fn; return () => {} }, emit: async () => ({ ok: true, inviteId: 'inv9', expiresAt: 1 }) }, notify: n, t, runJoin: vi.fn(), privateRooms: { rooms: [] }, socket: {} })
    const nA = notifier()
    const f = mkF(nA)
    await f.invite({ socketId: 'B' }, ROOM)
    expect(f.states.value.B.inviteId).toBe('inv9')
    handlers['group:invite-ended']({ inviteId: 'inv9', reason: 'expired' })
    expect(f.states.value.B).toBeUndefined()
    expect(nA.showInfo).toHaveBeenCalledWith('groupInvite.ended.expired')
    handlers['group:invite-request']({ inviteId: 'in1', roomId: ROOM, roomName: 'x', from: null, expiresAt: 1 })
    expect(f.incoming.value.inviteId).toBe('in1')
    handlers['group:invite-ended']({ inviteId: 'in1', reason: 'expired' })
    expect(f.incoming.value).toBeNull()
  })
  it('서버 오류 코드는 상태를 남기지 않고 안내한다 (ALREADY_IN 등)', async () => {
    const n = notifier()
    const f = useGroupDeviceInvite({ adapter: { on: () => () => {}, emit: async () => ({ ok: false, code: 'ALREADY_IN' }) }, notify: n, t, runJoin: vi.fn(), privateRooms: { rooms: [] }, socket: {} })
    const r = await f.invite({ socketId: 'B' }, ROOM)
    expect(r.ok).toBe(false)
    expect(f.states.value.B).toBeUndefined()
    expect(n.showError).toHaveBeenCalledWith('groupInvite.errors.ALREADY_IN')
  })
  it('같은 기기에 두 번 누르면 두 번째는 BUSY, 그룹 방이 아니면 보내지 않는다', async () => {
    const emit = vi.fn(async () => ({ ok: true, inviteId: 'i', expiresAt: 1 }))
    const f = useGroupDeviceInvite({ adapter: { on: () => () => {}, emit }, notify: notifier(), t, runJoin: vi.fn(), privateRooms: { rooms: [] }, socket: {} })
    await f.invite({ socketId: 'B' }, ROOM)
    expect((await f.invite({ socketId: 'B' }, ROOM)).code).toBe('BUSY')
    expect((await f.invite({ socketId: 'C' }, 'prv-old')).ok).toBe(false)
    expect(emit).toHaveBeenCalledTimes(1)
  })
  it('암호문이 안 풀리거나 방 ID가 다르면 입장하지 않고 오류 안내', async () => {
    const handlers = {}
    const n = notifier()
    const runJoin = vi.fn()
    const f = useGroupDeviceInvite({ adapter: { on: (e, fn) => { handlers[e] = fn; return () => {} }, emit: async () => ({ ok: true }) }, notify: n, t, runJoin, privateRooms: { rooms: [] }, socket: {} })
    handlers['group:invite-request']({ inviteId: 'in1', roomId: ROOM, roomName: '', from: null })
    await f.respond(true)
    await handlers['group:invite-payload']({ inviteId: 'in1', roomId: 'prv-g-' + 'cd34'.repeat(6), payload: {} }) // 다른 방 ID: 무시
    expect(runJoin).not.toHaveBeenCalled()
    await handlers['group:invite-payload']({ inviteId: 'in1', roomId: ROOM, payload: { epk: 'x', iv: 'y', ct: 'z' } }) // 복호화 실패
    expect(runJoin).not.toHaveBeenCalled()
    expect(n.showError).toHaveBeenCalledWith('groupInvite.errors.generic')
    expect(f.incoming.value).toBeNull()
  })
})
