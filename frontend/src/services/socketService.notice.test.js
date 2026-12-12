import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { socketService } from './socketService'

vi.mock('socket.io-client', () => ({ io: vi.fn(() => ({ on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false })) }))

const msg = { type: 'file-deleted', fileName: 'a.txt', roomId: 'r1' }

describe('publishNotice (파일 올림·삭제 알림 유실 방지)', () => {
  let emit, ackEmit
  beforeEach(() => {
    vi.useFakeTimers()
    socketService.disconnect()
    socketService._pendingNotices = []
    emit = vi.fn()
    ackEmit = vi.fn()
    socketService._wasConnected = true
    socketService.socket = { connected: true, emit, timeout: () => ({ emit: ackEmit }) }
  })
  afterEach(() => { vi.useRealTimers(); socketService._wasConnected = false; socketService.socket = null })

  it('끊겨 있을 때 보내면 던지지 않고 보관했다가 재연결 뒤 보낸다', () => {
    socketService.socket.connected = false
    expect(socketService.publishNotice(msg, 'ip')).toBe('queued')
    expect(emit).not.toHaveBeenCalled()
    socketService.socket.connected = true
    socketService._emitReconnected(false)
    expect(emit).toHaveBeenCalledWith('publish', msg, 'ip')
  })
  it('서버 응답이 있으면 다시 보내지 않는다', () => {
    socketService.publishNotice(msg, 'ip')
    ackEmit.mock.calls[0][3](null)
    socketService._emitReconnected(true)
    expect(emit).not.toHaveBeenCalled()
  })
  it('응답이 없으면(죽은 연결) 보관하고, 다시 붙은 뒤 한 번 더 보낸다', () => {
    socketService.publishNotice(msg, 'ip')
    ackEmit.mock.calls[0][3](new Error('timeout'))
    socketService.socket.connected = true
    socketService._emitReconnected(false)
    expect(emit.mock.calls.filter((c) => c[0] === 'publish')).toHaveLength(1)
  })
  it('5분 넘게 묵은 알림은 버린다', () => {
    socketService.socket.connected = false
    socketService.publishNotice(msg, 'ip')
    vi.advanceTimersByTime(6 * 60 * 1000)
    socketService.socket.connected = true
    socketService._emitReconnected(false)
    expect(emit).not.toHaveBeenCalled()
  })
})
