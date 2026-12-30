import { describe, it, expect, vi } from 'vitest'
import { ref, reactive } from 'vue'
import { useTextFlow } from './useTextFlow'
import { trackEvent } from '../../utils/analytics'
vi.mock('../../utils/analytics', () => ({ trackEvent: vi.fn() }))

const ME = { adj: 1, animal: 1 }
const OTHER = { adj: 2, animal: 3 }
const ROOM = 'prv-' + 'a'.repeat(24)
const text = (id, over = {}) => ({ id, content: id, roomId: 'I', timestamp: Number(id.slice(1)), sender: { identity: ME }, ...over })

function setup({ texts = [], files = [], devices = [{ socketId: 's1', identity: ME }], publish } = {}) {
  const notification = Object.fromEntries(['showError', 'showInfo', 'showSuccess', 'showAction', 'hideNotification'].map((k) => [k, vi.fn()]))
  const sharedTexts = ref([...texts])
  let n = 0
  const ctx = {
    notification,
    roomManager: { roomIds: ref(['G', 'I']), roomIdForScope: (s) => ({ ip: 'I', global: 'G' }[s] || s.slice(s.indexOf(':') + 1)) },
    shareScope: { scope: ref('ip') },
    publicGuard: { ensure: vi.fn(async () => true), markConfirmed: vi.fn() },
    lockState: { busy: {}, getLock: () => null, rememberDeleteKey: vi.fn() },
    privateRooms: { rooms: reactive([{ roomId: ROOM, status: 'online' }]), encryptFor: vi.fn(async (_r, c) => 'ENC:' + c) },
    textQueue: { supported: ref(true) },
    textShare: { sharedTexts, addText: (content, roomId) => { const x = { id: 'n' + n++, content, roomId, timestamp: 99 }; sharedTexts.value.push(x); return x }, removeText: vi.fn() },
    socket: { getSelfSender: () => ({ identity: ME }), mySocketId: ref('s1'), myIdentity: ref(ME), ipRoomDevices: ref(devices), publishWithAck: vi.fn(publish || (async () => ({ success: true }))) },
    nextTime: { markSuccess: vi.fn() },
    fileManager: { files: ref(files) },
    publishTargetForScope: (s) => s
  }
  useTextFlow(ctx)
  trackEvent.mockClear()
  return { ctx, notification, sent: () => ctx.socket.publishWithAck.mock.calls.map((c) => c[0]) }
}

describe('내 QR로 다른 네트워크 기기가 들어왔을 때 먼저 보낸 글', () => {
  it('내가 보낸 글을 보낸 순서대로 암호화해 새 방에만 보낸다', async () => {
    const s = setup({ texts: [text('t2'), text('t1')] })
    expect(await s.ctx.carryWaitingItems(ROOM)).toBe(2)
    expect(s.sent().map((m) => m.enc)).toEqual(['ENC:t1', 'ENC:t2'])
    expect(s.sent().every((m) => m.content === undefined && m.roomId !== 'I')).toBe(true)
    expect(s.notification.showSuccess).not.toHaveBeenCalled()
    expect(trackEvent.mock.calls).toEqual([['waiting_text_carried', { count: 2 }]])
  })
  it('받은 글·보낸 사람을 모르는 글·잠근 글·다른 방 글은 보내지 않는다', async () => {
    const s = setup({ texts: [text('t1', { sender: { identity: OTHER } }), text('t2', { sender: undefined }), text('t3', { locked: true }), text('t4', { roomId: 'G' })] })
    expect(await s.ctx.carryWaitingItems(ROOM)).toBe(0)
    expect(s.sent()).toEqual([])
  })
  it('같은 네트워크에 다른 기기가 있거나 명단을 모르면 보내지 않는다', async () => {
    for (const devices of [[{ socketId: 's1', identity: ME }, { socketId: 's2', identity: OTHER }], []]) {
      const s = setup({ texts: [text('t1')], devices })
      expect(await s.ctx.carryWaitingItems(ROOM)).toBe(0)
    }
  })
  it('같은 기기의 다른 탭은 나로 친다', async () => {
    const s = setup({ texts: [text('t1')], devices: [{ socketId: 's1', identity: ME }, { socketId: 's9', identity: ME }] })
    expect(await s.ctx.carryWaitingItems(ROOM)).toBe(1)
  })
  it('최근 5개까지만 보내고, 서버가 거절하면 멈춘다', async () => {
    const texts = [1, 2, 3, 4, 5, 6, 7].map((i) => text('t' + i))
    const s = setup({ texts })
    expect(await s.ctx.carryWaitingItems(ROOM)).toBe(5)
    expect(s.sent()[0].enc).toBe('ENC:t3')
    const r = setup({ texts, publish: async () => ({ success: false, code: 'RATE_LIMITED' }) })
    expect(await r.ctx.carryWaitingItems(ROOM)).toBe(0)
    expect(r.sent()).toHaveLength(1)
  })
  it('내가 올린 파일은 옮기지 않고 어디 있는지 알린다', async () => {
    const s = setup({ files: [{ name: 'a', roomId: 'I', uploader: { identity: ME } }] })
    await s.ctx.carryWaitingItems(ROOM)
    expect(s.notification.showInfo).toHaveBeenCalledTimes(1)
    const o = setup({ files: [{ name: 'a', roomId: 'I', uploader: { identity: OTHER } }] })
    await o.ctx.carryWaitingItems(ROOM)
    expect(o.notification.showInfo).not.toHaveBeenCalled()
  })
})
