import { describe, it, expect, beforeEach, vi } from 'vitest'
import { isR2DirectBlocked, markR2DirectBlocked, resetR2DirectBlocked, isProxyPartUrl, isR2DirectUrl, ensureR2DirectReachable } from './r2Reachability.js'

describe('r2Reachability', () => {
  beforeEach(() => resetR2DirectBlocked())

  it('기본은 직접 접속 가능, mark 후 세션 동안 유지', () => {
    expect(isR2DirectBlocked()).toBe(false)
    markR2DirectBlocked()
    expect(isR2DirectBlocked()).toBe(true)
    expect(sessionStorage.getItem('r2DirectBlocked')).toBe('1')
  })

  it('sessionStorage 값이 있으면(새로고침 후) 차단 상태로 읽는다', () => {
    sessionStorage.setItem('r2DirectBlocked', '1')
    expect(isR2DirectBlocked()).toBe(true)
  })

  it('프록시 파트 URL 판별', () => {
    expect(isProxyPartUrl('https://api.x/api/r2/multipart/part?roomId=a')).toBe(true)
    expect(isProxyPartUrl('https://api.x/api/r2/locked/multipart/part?roomId=a')).toBe(true)
    expect(isProxyPartUrl('https://acc.r2.cloudflarestorage.com/room/f?X-Amz=1')).toBe(false)
  })

  describe('ensureR2DirectReachable (이동 전 확인)', () => {
    const R2 = 'https://bucket.acc.r2.cloudflarestorage.com/room-x/a.apk?X-Amz-Signature=1'

    it('R2 직접 주소만 확인 대상', () => {
      expect(isR2DirectUrl(R2)).toBe(true)
      expect(isR2DirectUrl('https://store.clipboardapp.org/room-x/a.apk')).toBe(false)
      expect(isR2DirectUrl('blob:x')).toBe(false)
    })

    it('R2가 아닌 주소는 요청 없이 true', async () => {
      const fetchImpl = vi.fn()
      expect(await ensureR2DirectReachable('https://store.clipboardapp.org/r/a', { fetchImpl })).toBe(true)
      expect(fetchImpl).not.toHaveBeenCalled()
    })

    it('닿으면 true, no-cors·Range 0-0으로 1회만 확인하고 기억한다', async () => {
      const fetchImpl = vi.fn().mockResolvedValue({ type: 'opaque' })
      expect(await ensureR2DirectReachable(R2, { fetchImpl })).toBe(true)
      expect(await ensureR2DirectReachable(R2, { fetchImpl })).toBe(true)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      const [, init] = fetchImpl.mock.calls[0]
      expect(init.mode).toBe('no-cors')
      expect(init.headers.Range).toBe('bytes=0-0')
      expect(isR2DirectBlocked()).toBe(false)
    })

    it('네트워크 오류(차단 망)면 false + 세션 차단 표시', async () => {
      const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
      expect(await ensureR2DirectReachable(R2, { fetchImpl })).toBe(false)
      expect(isR2DirectBlocked()).toBe(true)
    })

    it('시간 초과는 차단으로 보지 않고 다음에 다시 확인한다', async () => {
      const fetchImpl = vi.fn((url, init) => new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }))
      expect(await ensureR2DirectReachable(R2, { fetchImpl, timeoutMs: 10 })).toBe(true)
      expect(isR2DirectBlocked()).toBe(false)
      await ensureR2DirectReachable(R2, { fetchImpl, timeoutMs: 10 })
      expect(fetchImpl).toHaveBeenCalledTimes(2)
    })
  })
})
