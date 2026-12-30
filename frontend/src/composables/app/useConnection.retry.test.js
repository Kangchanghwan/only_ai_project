import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, createApp } from 'vue'
import { createPinia } from 'pinia'
import { useConnection } from './useConnection'
vi.mock('../../services/p2pProbe', () => ({ startP2pProbe: vi.fn() }))
vi.mock('../../services/socketBridge', () => ({ subscribeReconnected: () => () => {}, subscribeIpRoomChanged: () => () => {} }))
vi.mock('../ui/useArrivalBadge', () => ({ useArrivalBadge: () => ({ promptVisible: { value: false } }) }))

function setup(connect) {
  const ctx = {
    shareScope: { scope: ref('ip') }, isConnecting: ref(false), connectFailed: ref(false),
    socket: { isConnected: ref(false), connect: vi.fn(connect), disconnect: vi.fn() },
    roomManager: { roomIds: ref([]), setRooms: vi.fn(), leaveRoom: vi.fn() },
    fileManager: { clearFiles: vi.fn(), loadFilesFromRooms: vi.fn() }, textShare: { clearAllTexts: vi.fn() },
    textQueue: { loadRooms: vi.fn(async () => {}) }, initialTextsLoading: ref(false), listRoomIds: ref([]),
    notification: { showError: vi.fn(), showSuccess: vi.fn() }, push: { sync: vi.fn() },
    rejoinPrivateRooms: vi.fn(), setupSocketListeners: vi.fn(), pairFlow: { enabled: false }
  }
  const app = createApp({ setup() { useConnection(ctx); return () => null } })
  app.use(createPinia()).mount(document.createElement('div'))
  return { ctx, app }
}

describe('첫 연결 다시 시도', () => {
  let app
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => { app?.unmount(); vi.useRealTimers() })

  it('한 번 실패해도 알리지 않고 다시 붙는다. 실패한 소켓은 끊는다', async () => {
    let n = 0
    const s = setup(async () => { if (++n === 1) throw new Error('x'); return { globalRoomId: 'G', ipRoomId: 'I' } }); app = s.app
    const p = s.ctx.connectToRoom()
    await vi.advanceTimersByTimeAsync(1000)
    await p
    expect(s.ctx.socket.disconnect).toHaveBeenCalledTimes(1)
    expect(s.ctx.roomManager.setRooms).toHaveBeenCalledWith({ globalRoomId: 'G', ipRoomId: 'I' })
    expect(s.ctx.notification.showError).not.toHaveBeenCalled()
    expect(s.ctx.connectFailed.value).toBe(false)
  })

  it('끝내 실패하면 한 번 알리고, 인터넷이 돌아오면 다시 연결한다', async () => {
    const s = setup(async () => { throw new Error('x') }); app = s.app
    const p = s.ctx.connectToRoom()
    expect(s.ctx.connectToRoom()).toBe(p) // 연결 중에 또 불러도 소켓은 하나
    await vi.advanceTimersByTimeAsync(5000)
    await p
    expect(s.ctx.socket.connect).toHaveBeenCalledTimes(3)
    expect(s.ctx.notification.showError).toHaveBeenCalledTimes(1)
    expect(s.ctx.connectFailed.value).toBe(true)
    expect(s.ctx.isConnecting.value).toBe(false)
    window.dispatchEvent(new Event('online'))
    expect(s.ctx.socket.connect).toHaveBeenCalledTimes(4)
  })
})
