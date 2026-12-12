import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { socketService } from './socketService'

vi.mock('socket.io-client', () => ({ io: vi.fn(() => ({ on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false })) }))
const setVis = (s) => { Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }

describe('명단 재동기화 (놓친 delta 복구)', () => {
  let emit
  beforeEach(() => {
    vi.useFakeTimers()
    socketService.disconnect()
    emit = vi.fn()
    socketService._wasConnected = true
    socketService.socket = { connected: true, emit, timeout: () => ({ emit: vi.fn() }) }
    socketService.ipRoomId.value = 'ip1'
    socketService.globalRoomId.value = 'g1'
    socketService.privateRoomDevices.value = { 'prv-a': [] }
  })
  afterEach(() => { vi.useRealTimers(); socketService._wasConnected = false; socketService.socket = null; socketService.privateRoomDevices.value = {}; setVis('visible') })

  it('3초 넘게 가려졌다 돌아오면 ip·global·prv 스냅샷을 요청한다', () => {
    setVis('hidden'); vi.advanceTimersByTime(3500); setVis('visible')
    const rooms = emit.mock.calls.filter((c) => c[0] === 'room-snapshot').map((c) => c[1].roomId)
    expect(rooms).toEqual(['ip1', 'g1', 'prv-a'])
  })
  it('짧게(3초 미만) 가려졌다면 요청하지 않는다', () => {
    setVis('hidden'); vi.advanceTimersByTime(1000); setVis('visible')
    expect(emit.mock.calls.some((c) => c[0] === 'room-snapshot')).toBe(false)
  })
  it('연결이 없으면 요청하지 않는다', () => {
    socketService.socket.connected = false
    socketService.refreshRosters()
    expect(emit).not.toHaveBeenCalled()
  })
  it('RATE_LIMITED·실패 응답은 조용히 무시, prv 스냅샷은 privateRoomDevices에 반영', () => {
    socketService.refreshRosters()
    const acks = emit.mock.calls.map((c) => c[2])
    expect(() => acks[0]({ ok: false, code: 'RATE_LIMITED' })).not.toThrow()
    acks[2]({ ok: true, snapshot: { roomId: 'prv-a', devices: [{ socketId: 'x' }] } })
    expect(socketService.privateRoomDevices.value['prv-a']).toEqual([{ socketId: 'x' }])
  })
})
