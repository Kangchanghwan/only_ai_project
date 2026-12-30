import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sockets = []
vi.mock('socket.io-client', () => ({
  io: vi.fn((url, opts) => {
    class FakeSocket {
      constructor() { this.handlers = {}; this.connected = false; this.id = 'S1'; this.opts = opts; this.disconnect = vi.fn(() => { this.connected = false }) }
      on(e, f) { (this.handlers[e] ||= []).push(f); return this }
      once(e, f) { return this.on(e, f) }
      off(e, f) { this.handlers[e] = (this.handlers[e] || []).filter((x) => x !== f) }
      listeners(e) { return [...(this.handlers[e] || [])] }
      fire(e, ...a) { for (const f of this.listeners(e)) f(...a) }
      onevent(p) { this.fire(...p.data) }
      emit() {}
      timeout() { return this }
      removeAllListeners() { this.handlers = {} }
    }
    const s = new FakeSocket()
    sockets.push(s)
    return s
  })
}))

const packet = (...data) => ({ data })
const registered = packet('registered', { globalRoomId: 'G', ipRoomId: 'I', roomTokens: {} })
let early, service

beforeEach(async () => {
  vi.resetModules()
  sockets.length = 0
  localStorage.clear()
  early = await import('./earlySocket.js')
  service = (await import('./socketService.js')).socketService
})
afterEach(() => { vi.useRealTimers(); service.destroy() })

describe('이른 연결 이어받기', () => {
  it('먼저 만든 소켓을 그대로 쓰고, 쌓인 메시지를 순서대로 넘긴다', async () => {
    early.startEarlySocket()
    const s = sockets[0]
    s.connected = true
    s.fire('connect')
    s.onevent(registered)
    s.onevent(packet('room-users', { roomId: 'I', devices: [{ socketId: 'S1' }, { socketId: 'S2' }], rev: 1 }))
    const seen = []
    const rooms = await service.connect()
    expect(sockets).toHaveLength(1)
    expect(rooms).toMatchObject({ globalRoomId: 'G', ipRoomId: 'I' })
    expect(service.isConnected.value).toBe(true)
    expect(service.mySocketId.value).toBe('S1')
    // 등록 처리를 마친 뒤에 붙인 리스너도 그 뒤 메시지를 빠짐없이 받는다
    service.on('message', (m) => seen.push(m))
    s.onevent(packet('message', 'hello'))
    expect(seen).toEqual([])
    await new Promise((r) => setTimeout(r, 5))
    expect(service.ipRoomDevices.value).toHaveLength(2)
    expect(seen).toEqual(['hello'])
    s.onevent(packet('message', 'again'))
    expect(seen).toEqual(['hello', 'again'])
  })

  it('아직 등록 전이면 평소처럼 등록을 기다린다', async () => {
    early.startEarlySocket()
    const p = service.connect()
    const s = sockets[0]
    s.connected = true
    s.fire('connect')
    s.onevent(registered)
    await expect(p).resolves.toMatchObject({ ipRoomId: 'I' })
    expect(sockets).toHaveLength(1)
  })

  it('그 사이 끊겼거나 실패했으면 버리고 새로 연결한다', () => {
    early.startEarlySocket()
    sockets[0].fire('connect_error', new Error('x'))
    service.connect().catch(() => {})
    expect(sockets[0].disconnect).toHaveBeenCalled()
    expect(sockets).toHaveLength(2)
    expect(service.socket).toBe(sockets[1])
  })

  it('이어받지 않으면 20초 뒤 끊는다', () => {
    vi.useFakeTimers()
    early.startEarlySocket()
    vi.advanceTimersByTime(early.EARLY_UNCLAIMED_MS)
    expect(sockets[0].disconnect).toHaveBeenCalled()
    expect(early.takeEarlySocket(() => ({}))).toBeNull()
  })

  it('보던 범위의 첫 파일 목록을 요청하고, 비공개 방이면 요청하지 않는다', async () => {
    const lists = async () => {
      early.startEarlySocket()
      const s = sockets.at(-1)
      const auth = await new Promise((r) => s.opts.auth(r))
      early.takeEarlySocket(() => ({}))
      return auth.lists
    }
    expect(await lists()).toEqual({ files: 'ip' })
    localStorage.setItem('share-scope', 'global')
    expect(await lists()).toEqual({ files: 'global' })
    localStorage.setItem('share-scope-prv', 'prv-1')
    expect(await lists()).toEqual({})
  })

  it('받기 링크·잠긴 파일 링크·프리렌더에서는 미리 연결하지 않는다', () => {
    const at = (hash, extra = {}) => early.shouldConnectEarly({ location: { hash }, ...extra })
    expect(at('')).toBe(true)
    expect(at('#/download?r=1&f=2')).toBe(false)
    expect(at('', { __csLockedLink: '#/lk?r=1' })).toBe(false)
    expect(at('', { __PRERENDER__: true })).toBe(false)
  })
})
