import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useCarryTexts } from './useCarryTexts'
import { trackEvent } from '../../utils/analytics'
vi.mock('../../utils/analytics', () => ({ trackEvent: vi.fn() }))

const ME = { adj: 1, animal: 1 }
const OTHER = { adj: 2, animal: 3 }
const ROOM = 'prv-' + 'a'.repeat(24)
const PEER = { socketId: 'p1' }
const text = (id, over = {}) => ({ id, content: id, roomId: 'I', timestamp: Number(id.slice(1)), sender: { identity: ME }, ...over })

function setup({ texts = [], here = [], files = [], send = async () => true } = {}) {
  const ctx = {
    notification: { showInfo: vi.fn() },
    roomManager: { roomIdForScope: () => 'I' },
    socket: { getSelfSender: () => ({ identity: ME }) },
    fileManager: { files: ref(files) },
    textShare: { sharedTexts: ref(texts) },
    incomingSession: ref(null),
    pairFlow: { respond: vi.fn(async () => ({ ok: true })) },
    handleAddText: vi.fn(send)
  }
  useCarryTexts(ctx)
  here.forEach(ctx.rememberSentText)
  const ask = (over = {}) => { ctx.incomingSession.value = { sessionId: 'x' + Math.random(), viaQr: true, sameNetwork: false, peer: PEER, ...over }; return ctx.carryChoices.value }
  const accept = (...ids) => ctx.respondPair({ accept: true, same: true, carry: ids })
  return { ctx, ask, accept, sent: () => ctx.handleAddText.mock.calls.map((c) => c[0]) }
}
beforeEach(() => trackEvent.mockClear())

describe('수락 창에 보일 글', () => {
  it('이 탭에서 보낸 글이 앞, 전부터 있던 글은 예전 글로 뒤에 둔다', () => {
    const s = setup({ texts: [text('t1'), text('t2')], here: ['t2'] })
    expect(s.ask()).toEqual([{ key: 't2', name: 't2', old: false }, { key: 't1', name: 't1', old: true }])
  })
  it('남의 글·보낸 사람을 모르는 글·잠근 글·다른 방 글은 나오지 않는다', () => {
    const s = setup({ texts: [text('t1', { sender: { identity: OTHER } }), text('t2', { sender: undefined }), text('t3', { locked: true }), text('t4', { roomId: 'G' })] })
    expect(s.ask()).toEqual([])
  })
  it('QR 요청이 아니거나 같은 네트워크면 묻지 않는다', () => {
    const s = setup({ texts: [text('t1')] })
    expect(s.ask({ viaQr: false })).toEqual([])
    expect(s.ask({ sameNetwork: true })).toEqual([])
  })
  it('최근 5개까지, 첫 줄만 보인다', () => {
    const s = setup({ texts: [1, 2, 3, 4, 5, 6, 7].map((i) => text('t' + i, { content: `첫${i}\n둘` })) })
    expect(s.ask().map((x) => x.name)).toEqual(['첫3', '첫4', '첫5', '첫6', '첫7'])
  })
})

describe('고른 글 보내기', () => {
  it('고른 글만 보낸 순서대로 새 방에 보낸다', async () => {
    const s = setup({ texts: [text('t3'), text('t1'), text('t2')], here: ['t3'] })
    s.ask(); await s.accept('t3', 't1')
    expect(s.ctx.pairFlow.respond).toHaveBeenCalledWith(true, { block: undefined, same: true, mismatch: undefined })
    expect(await s.ctx.carryPicked(ROOM, PEER)).toBe(2)
    expect(s.sent()).toEqual(['t1', 't3'])
    expect(s.ctx.handleAddText.mock.calls[0][1]).toContain(ROOM)
    expect(trackEvent.mock.calls).toEqual([['carry_choice', { shown: 3, picked: 2 }], ['waiting_text_carried', { count: 2 }]])
  })
  it('거절했거나, 모두 뺐거나, 다른 상대의 방이면 보내지 않는다', async () => {
    const s = setup({ texts: [text('t1')], here: ['t1'] })
    s.ask(); await s.ctx.respondPair({ accept: false }); await s.ctx.carryPicked(ROOM, PEER)
    s.ask(); await s.accept(); await s.ctx.carryPicked(ROOM, PEER)
    s.ask(); await s.accept('t1'); await s.ctx.carryPicked(ROOM, { socketId: 'other' })
    expect(s.sent()).toEqual([])
    expect(s.ctx.notification.showInfo).not.toHaveBeenCalled()
  })
  it('고른 뒤 지운 글은 보내지 않고, 서버가 거절하면 멈춘다', async () => {
    const s = setup({ texts: [text('t1')], here: ['t1'] })
    s.ask(); await s.accept('t1')
    s.ctx.textShare.sharedTexts.value = []
    expect(await s.ctx.carryPicked(ROOM, PEER)).toBe(0)
    const r = setup({ texts: [text('t1'), text('t2')], send: async () => false })
    r.ask(); await r.accept('t1', 't2')
    expect(await r.ctx.carryPicked(ROOM, PEER)).toBe(0)
    expect(r.sent()).toHaveLength(1)
  })
  it('내 파일이 있으면 옮기지 않고 어디 있는지 알린다. 목록이 새 방 것으로 바뀐 뒤에도 알린다', async () => {
    const s = setup({ files: [{ name: 'a', roomId: 'I', uploader: { identity: ME } }] })
    expect(s.ask()).toEqual([])
    await s.accept()
    s.ctx.fileManager.files.value = []
    await s.ctx.carryPicked(ROOM, PEER)
    expect(s.ctx.notification.showInfo).toHaveBeenCalledTimes(1)
    const o = setup({ files: [{ name: 'a', roomId: 'I', uploader: { identity: OTHER } }] })
    o.ask(); await o.accept(); await o.ctx.carryPicked(ROOM, PEER)
    expect(o.ctx.notification.showInfo).not.toHaveBeenCalled()
  })
})
