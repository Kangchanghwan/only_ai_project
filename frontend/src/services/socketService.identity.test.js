import { describe, it, expect, beforeEach, vi } from 'vitest'
import { socketService, REROLL_COOLDOWN_MS } from './socketService'
import { io } from 'socket.io-client'

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({ on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }))
}))

describe('SocketService - 정체성', () => {
  beforeEach(() => {
    socketService.disconnect()
    socketService.myIdentity.value = null
    socketService.rerollAvailableAt.value = 0
    localStorage.clear()
  })

  it('서버가 준 정체성을 상태에 반영하고 localStorage에 저장한다', () => {
    socketService._applyIdentity({ adj: 3, animal: 5 })
    expect(socketService.myIdentity.value).toEqual({ adj: 3, animal: 5 })
    expect(JSON.parse(localStorage.getItem('clipboard-identity'))).toMatchObject({ adj: 3, animal: 5 })
  })

  it('identity가 없거나 잘못되면(구버전 백엔드) 무시한다', () => {
    socketService._applyIdentity(undefined)
    socketService._applyIdentity({ adj: 99, animal: 0 })
    expect(socketService.myIdentity.value).toBeNull()
    expect(localStorage.getItem('clipboard-identity')).toBeNull()
  })

  it('접속 시 auth에 저장된 정체성과 힌트를 담는 함수를 넘긴다', async () => {
    localStorage.setItem('clipboard-identity', JSON.stringify({ adj: 2, animal: 4, savedAt: Date.now() }))
    socketService.connect().catch(() => {})
    const opts = io.mock.calls.at(-1)[1]
    expect(typeof opts.auth).toBe('function')
    const auth = await new Promise((resolve) => opts.auth(resolve))
    expect(auth.identity).toEqual({ adj: 2, animal: 4 })
    expect(auth.hints).toBeTypeOf('object')
  })

  it('다시 뽑기: 서버 응답을 반영하고, 쿨다운 중에는 요청을 보내지 않는다', async () => {
    const emit = vi.fn((event, cb) => cb({ ok: true, identity: { adj: 7, animal: 8 } }))
    socketService.socket = { connected: true, emit }
    const first = await socketService.rerollIdentity()
    expect(first.ok).toBe(true)
    expect(socketService.myIdentity.value).toEqual({ adj: 7, animal: 8 })
    expect(socketService.rerollAvailableAt.value).toBeGreaterThan(Date.now() + REROLL_COOLDOWN_MS - 500)

    const second = await socketService.rerollIdentity()
    expect(second).toEqual({ ok: false, error: 'cooldown' })
    expect(emit).toHaveBeenCalledTimes(1)
    socketService.socket = null
  })

  it('getSelfSender: 내 소켓의 기기 정보를 서버 sender와 같은 모양으로 돌려준다', () => {
    socketService.mySocketId.value = 'me'
    socketService.ipRoomDevices.value = [
      { socketId: 'x', identity: { adj: 0, animal: 0 }, deviceLabel: 'mac', browser: 'Chrome', os: 'macOS', joinedAt: 1 },
      { socketId: 'me', identity: { adj: 1, animal: 1 }, deviceLabel: 'android_phone', browser: 'Chrome', model: 'Pixel 8', os: 'Android', joinedAt: 2 }
    ]
    expect(socketService.getSelfSender()).toEqual({
      socketId: 'me', identity: { adj: 1, animal: 1 }, deviceLabel: 'android_phone', browser: 'Chrome', model: 'Pixel 8'
    })
    socketService.ipRoomDevices.value = []
    expect(socketService.getSelfSender()).toBeUndefined()
    socketService.mySocketId.value = null
  })
})

describe('SocketService - 클라이언트 인스턴스 ID / 페이지 수명주기', () => {
  it('auth.clientId는 재접속해도 같고 storage에 저장하지 않는다', async () => {
    socketService.disconnect()
    socketService.connect().catch(() => {})
    const a1 = await new Promise((r) => io.mock.calls.at(-1)[1].auth(r))
    socketService.disconnect()
    socketService.connect().catch(() => {})
    const a2 = await new Promise((r) => io.mock.calls.at(-1)[1].auth(r))
    expect(a1.clientId).toBeTruthy()
    expect(a2.clientId).toBe(a1.clientId)
    expect(a1.identity === undefined || 'identity' in a1).toBe(true)
    expect(JSON.stringify({ ...localStorage })).not.toContain(a1.clientId)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(a1.clientId)
  })

  it('pagehide에서 소켓을 끊고, bfcache 복원(pageshow persisted)에서만 다시 접속한다', () => {
    const disconnect = vi.fn()
    socketService.socket = { connected: true, disconnect }
    window.dispatchEvent(new Event('pagehide'))
    expect(disconnect).toHaveBeenCalled()
    const spy = vi.spyOn(socketService, '_attemptReconnect').mockResolvedValue()
    socketService.socket = { connected: false, disconnect }
    socketService._wasConnected = true
    window.dispatchEvent(new Event('pageshow'))
    expect(spy).not.toHaveBeenCalled()
    const ev = new Event('pageshow'); ev.persisted = true
    window.dispatchEvent(ev)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
    socketService._wasConnected = false
    socketService.socket = null
  })
})

describe('SocketService - registered 재수신', () => {
  it('두 번째 registered(IP 방 변경)도 반영하고 기기 목록을 비운 뒤 알린다', () => {
    socketService.disconnect()
    socketService.connect().catch(() => {})
    const sock = io.mock.results.at(-1).value
    const handler = sock.on.mock.calls.find((c) => c[0] === 'registered')[1]
    const changed = vi.fn()
    socketService.onIpRoomChanged(changed)
    handler({ globalRoomId: 'g1', ipRoomId: 'ip-A', identity: { adj: 1, animal: 1 } })
    expect(socketService.ipRoomId.value).toBe('ip-A')
    expect(changed).not.toHaveBeenCalled()
    socketService.ipRoomDevices.value = [{ socketId: 'old' }]
    sock.recovered = true
    handler({ globalRoomId: 'g1', ipRoomId: 'ip-B', identity: { adj: 2, animal: 2 } })
    expect(socketService.ipRoomId.value).toBe('ip-B')
    expect(socketService.ipRoomDevices.value).toEqual([])
    expect(socketService.myIdentity.value).toEqual({ adj: 2, animal: 2 })
    expect(changed).toHaveBeenCalledWith('ip-A', 'ip-B')
    // 같은 방이면 다시 알리지 않는다
    handler({ globalRoomId: 'g1', ipRoomId: 'ip-B' })
    expect(changed).toHaveBeenCalledTimes(1)
    socketService._onIpRoomChangedCallbacks = []
    socketService.disconnect()
  })
})

describe('다시 뽑기: 화면이 서버 결과와 일치', () => {
  it('서버가 거절하면 이름은 그대로, 응답 전에는 쿨다운을 걸지 않고 겹쳐 눌러도 한 번만 보낸다', async () => {
    let reply
    const emit = vi.fn((event, cb) => { reply = cb })
    socketService.socket = { connected: true, emit }
    socketService.rerollAvailableAt.value = 0
    const before = socketService.myIdentity.value
    const p1 = socketService.rerollIdentity()
    expect(socketService.rerollAvailableAt.value).toBe(0) // 응답 전: 아직 잠그지 않는다
    const p2 = await socketService.rerollIdentity() // 처리 중 겹친 요청
    expect(p2).toEqual({ ok: false, error: 'cooldown' })
    expect(emit).toHaveBeenCalledTimes(1)
    reply({ ok: false, error: 'cooldown' })
    expect((await p1).ok).toBe(false)
    expect(socketService.myIdentity.value).toEqual(before) // 이름 그대로
    expect(socketService.rerollAvailableAt.value).toBeGreaterThan(Date.now())
    socketService.socket = null
  })
})

describe('getSelfSender 폴백', () => {
  it('명단에 내 줄이 없어도 내 이름표로 보낸 사람을 만든다', () => {
    socketService.ipRoomDevices.value = []
    socketService.globalRoomDevices.value = []
    socketService.mySocketId.value = 'me2'
    socketService.myIdentity.value = { adj: 1, animal: 2, suffix: 3 }
    expect(socketService.getSelfSender()).toEqual({ socketId: 'me2', identity: { adj: 1, animal: 2, suffix: 3 } })
  })
})
