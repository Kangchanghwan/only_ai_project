import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { usePairFlow } from './usePairFlow.js'
import { usePrivateRooms } from '../room/usePrivateRooms.js'
import { generateEphemeral } from '../../utils/pairCrypto.js'

// 서버 이벤트를 흉내 내는 가짜 어댑터
function fakeAdapter() {
  const handlers = new Map()
  const emitted = []
  return {
    emitted,
    emit: vi.fn(async (event, payload) => {
      emitted.push([event, payload])
      if (event === 'pair:invite') return { ok: true, sessionId: 'S1', expiresAt: Date.now() + 60000 }
      return { ok: true }
    }),
    on: (ev, fn) => { handlers.set(ev, fn) },
    off: (ev) => { handlers.delete(ev) },
    fire: (ev, payload) => handlers.get(ev)?.(payload)
  }
}
const t = (k, p) => (p ? `${k}:${JSON.stringify(p)}` : k)
const peer = { socketId: 'B', identity: { adj: 1, animal: 1 }, deviceType: 'mobile', browser: 'Safari', os: 'iOS' }

describe('usePairFlow', () => {
  let adapter, notify, track, flow
  beforeEach(() => {
    usePrivateRooms().resetPrivateRooms()
    adapter = fakeAdapter()
    notify = { showInfo: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }
    track = vi.fn()
    flow = usePairFlow({ adapter, privateRooms: usePrivateRooms(), notify, track, t })
  })
  afterEach(() => { flow.destroy(); document.title = '' })

  it('초대하면 해당 기기 행이 pending이 되고 GA pair_invite, 취소하면 사라진다', async () => {
    await flow.invite({ socketId: 'B' })
    expect(track).toHaveBeenCalledWith('pair_invite')
    expect(flow.pairStates.value.B).toMatchObject({ state: 'pending', sessionId: 'S1' })
    await flow.cancel('S1')
    expect(adapter.emitted.some(([e]) => e === 'pair:cancel')).toBe(true)
    expect(flow.pairStates.value.B).toBeUndefined()
    expect(notify.showInfo).not.toHaveBeenCalled() // 내가 취소한 것은 알리지 않음
  })

  it('초대 실패 코드는 토스트로 안내한다', async () => {
    adapter.emit.mockImplementationOnce(async () => ({ ok: false, code: 'COOLDOWN' }))
    await flow.invite({ socketId: 'B' })
    expect(notify.showError).toHaveBeenCalledWith('pair.errors.COOLDOWN')
    expect(flow.pairStates.value.B).toBeUndefined()
  })

  it('받은 요청: 첫 요청이 incoming, pair_incoming 이벤트, 숨겨진 탭이면 제목에 "(1) ", 응답하면 복원', async () => {
    document.title = 'Clipboard'
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    adapter.fire('pair:incoming', { sessionId: 'R1', from: peer, sameNetwork: true, expiresAt: 1 })
    adapter.fire('pair:incoming', { sessionId: 'R2', from: peer, sameNetwork: false, expiresAt: 1 })
    expect(flow.incoming.value.sessionId).toBe('R1')
    expect(track).toHaveBeenCalledWith('pair_incoming', { same_network: true })
    expect(document.title).toBe('(1) Clipboard')
    await flow.respond(false, { block: true })
    expect(track).toHaveBeenCalledWith('pair_decline', { blocked: true })
    expect(adapter.emitted.find(([e]) => e === 'pair:respond')[1]).toMatchObject({ sessionId: 'R1', accept: false, block: true })
    expect(flow.incoming.value.sessionId).toBe('R2') // 대기열의 다음 요청
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(document.title).toBe('Clipboard')
  })

  it('만료된 QR 링크는 오류 대신 안내 토스트(사이트는 정상으로 열린다)', async () => {
    await flow.invite({ socketId: 'B' })
    adapter.fire('pair:ended', { sessionId: 'S1', reason: 'qr-expired' })
    expect(notify.showInfo).toHaveBeenCalledWith('qrLink.expiredSoft')
    expect(notify.showError).not.toHaveBeenCalledWith('qrLink.expired')
  })

  it('상대가 거절/불일치로 끝나면 사유 토스트와 pair_mismatch 이벤트', async () => {
    await flow.invite({ socketId: 'B' })
    adapter.fire('pair:ended', { sessionId: 'S1', reason: 'declined' })
    expect(notify.showInfo).toHaveBeenCalledWith('pair.ended.declined')
    adapter.fire('pair:incoming', { sessionId: 'R9', from: peer, sameNetwork: true })
    adapter.fire('pair:ended', { sessionId: 'R9', reason: 'mismatch' })
    expect(track).toHaveBeenCalledWith('pair_mismatch')
    expect(notify.showError).toHaveBeenCalledWith('pair.ended.mismatch')
  })

  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)) }

  it('v3 보낸 쪽: invite에 pk가 실리고, 상대 pk가 오면 pending 상태에 sas가 실려 제자리에서 확인할 수 있다', async () => {
    await flow.invite({ socketId: 'B' })
    const inv = adapter.emitted.find(([e]) => e === 'pair:invite')[1]
    expect(inv.to).toBe('B')
    expect(typeof inv.pk).toBe('string')
    const eph = await generateEphemeral()
    adapter.fire('pair:signal', { sessionId: 'S1', data: { t: 'pk', v: 1, pk: eph.publicRaw } })
    await settle()
    expect(flow.pairStates.value.B.sas).toHaveLength(4)
    expect(flow.pairStates.value.B.confirmed).toBe(false)
    await flow.confirmInvite('S1')
    expect(flow.pairStates.value.B).toMatchObject({ state: 'pending', confirmed: true })
    expect(adapter.emitted).toContainEqual(['pair:confirm', { sessionId: 'S1', same: true }])
    expect(track).toHaveBeenCalledWith('pair_confirm', { same: true })
    expect(flow.confirming.value).toBeNull() // 가운데 확인 시트는 쓰지 않는다
  })

  it('v3 받는 쪽: pk가 실린 요청은 바로 그림이 준비되고, 수락(same) 뒤엔 대기 세션이 되며 가운데 시트는 뜨지 않는다', async () => {
    const eph = await generateEphemeral()
    adapter.fire('pair:incoming', { sessionId: 'R1', from: peer, sameNetwork: true, expiresAt: Date.now() + 60000, pk: eph.publicRaw })
    await settle()
    expect(flow.incoming.value.sas).toHaveLength(4)
    expect(adapter.emitted).toContainEqual(['pair:signal', expect.objectContaining({ sessionId: 'R1' })])
    await flow.respond(true, { same: true })
    expect(adapter.emitted).toContainEqual(['pair:respond', { sessionId: 'R1', accept: true, same: true }])
    expect(flow.incoming.value).toBeNull()
    expect(flow.respondedWaiting.value.sessionId).toBe('R1')
    expect(flow.confirming.value).toBeNull()
  })

  it('"그림이 달라요"는 거절로 보내고 mismatch 안내(pair_mismatch)를 낸다', async () => {
    const eph = await generateEphemeral()
    adapter.fire('pair:incoming', { sessionId: 'R2', from: peer, sameNetwork: true, expiresAt: Date.now() + 60000, pk: eph.publicRaw })
    await settle()
    await flow.respond(false, { mismatch: true })
    expect(adapter.emitted).toContainEqual(['pair:respond', { sessionId: 'R2', accept: false }])
    expect(notify.showError).toHaveBeenCalledWith('pair.ended.mismatch')
    expect(track).toHaveBeenCalledWith('pair_mismatch')
  })

  it('그룹 방(peer 없음)이 있어도 기기 행 상태·완료 처리가 예외 없이 동작한다', async () => {
    const pr = usePrivateRooms()
    const secret = new Uint8Array(32).fill(3)
    await pr.addRoom({ roomId: 'prv-g-' + 'ab12'.repeat(6), roomSecret: secret, ticket: 't', name: '방' })
    expect(pr.rooms[0].status).toBe('online')
    expect(pr.rooms[0].peer).toBeNull()
    expect(flow.pairStates.value).toEqual({}) // 그룹 방은 기기 행을 "연결됨"으로 만들지 않는다
    // 같은 자리의 1:1 방과 섞여 있어도 1:1 기기만 paired
    await pr.addRoom({ roomId: 'prv-' + 'cd34'.repeat(6), peer, roomSecret: new Uint8Array(32).fill(4), ticket: 'u' })
    expect(flow.pairStates.value.B).toMatchObject({ state: 'paired' })
    pr.setStatus('prv-g-' + 'ab12'.repeat(6), 'offline')
    expect(Object.keys(flow.pairStates.value)).toEqual(['B'])
  })
})

describe('usePairFlow 방 이름·같은 방 표시 (1:1 연결로 만든 방도 하나의 방)', () => {
  const t2 = (k, p) => (k === 'group.defaultName' ? `${p.name}의 방` : k === 'identity.nameFormat' ? `${p.adj}${p.animal}` : k.startsWith('identity.adj') ? '졸린' : k.startsWith('identity.animal') ? '판다' : k.startsWith('identity.') ? k : (p ? `${k}:${JSON.stringify(p)}` : k))
  const NEW = 'prv-g-' + 'ab12'.repeat(6)
  const mk = (extra = {}) => {
    const pr = usePrivateRooms()
    pr.resetPrivateRooms()
    const flow = usePairFlow({ adapter: fakeAdapter(), privateRooms: pr, notify: { showInfo: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }, track: vi.fn(), t: t2, getMyName: () => '내기기', ...extra })
    return { pr, flow }
  }
  const done = (role) => ({ roomId: NEW, peer, roomSecret: new Uint8Array(32).fill(5), ticket: 'pv1.x', role })

  it('요청한 쪽(initiator)은 내 이름, 받은 쪽(responder)은 peer 이름을 방 이름으로 저장하고 inviteSecret도 남긴다', async () => {
    const a = mk()
    await a.flow.handlePaired(done('initiator'))
    expect(a.pr.rooms[0].name).toBe('내기기의 방')
    expect(await a.pr.inviteSecretFor(NEW)).toHaveLength(32)
    a.flow.destroy()
    const b = mk({ getMyName: () => '받은기기' })
    await b.flow.handlePaired(done('responder'))
    expect(b.pr.rooms[0].name).toBe('졸린판다의 방')
    b.flow.destroy()
  })

  it('새 방은 접속 중인 기기가 정확히 2대일 때만 "같은 방", 3대면 아니다. 예전 방은 그대로', async () => {
    const count = ref(2)
    const { pr, flow } = mk({ getRoomDeviceCount: () => count.value })
    await flow.handlePaired(done('initiator'))
    expect(flow.pairStates.value.B).toMatchObject({ state: 'paired', roomId: NEW })
    count.value = 3
    expect(flow.pairStates.value.B).toBeUndefined()
    await pr.addRoom({ roomId: 'prv-' + 'cd34'.repeat(6), peer: { ...peer, socketId: 'C' }, roomSecret: new Uint8Array(32).fill(6), ticket: 'u' })
    expect(flow.pairStates.value.C).toMatchObject({ state: 'paired' })
    flow.destroy()
  })

  it('peer 없이 같이 쓰는 그룹 방에 정확히 2대가 있으면 상대 기기는 "같은 방"으로 바뀐다 (서버 pair:invite 규칙)', async () => {
    const devs = ref([{ socketId: 'ME' }, { socketId: 'Z' }])
    const { pr, flow } = mk({ getRoomDevices: () => devs.value, getMySocketId: () => 'ME' })
    const gid = 'prv-g-' + 'ab12'.repeat(6)
    await pr.addRoom({ roomId: gid, peer: null, roomSecret: new Uint8Array(32).fill(7), ticket: 't', name: '방' })
    expect(flow.pairStates.value.Z).toMatchObject({ state: 'paired', roomId: gid })
    devs.value = [...devs.value, { socketId: 'Y' }]
    expect(flow.pairStates.value.Z).toBeUndefined()
    flow.destroy()
  })
})
