import { describe, it, expect, vi } from 'vitest'
import { recoverFromChunkError, installChunkErrorRecovery, RELOAD_KEY } from './chunkErrorRecovery'

const mkStorage = (init = {}) => { const m = { ...init }; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v }, m } }
const mk = (over = {}) => ({ storage: mkStorage(), now: () => 100000, isUploading: () => false, reload: vi.fn(), notify: vi.fn(), ...over })

describe('chunkErrorRecovery', () => {
  it('처음 실패하면 시각을 남기고 새로고침한다', () => {
    const o = mk()
    expect(recoverFromChunkError(o)).toBe('reload')
    expect(o.reload).toHaveBeenCalledTimes(1)
    expect(o.storage.m[RELOAD_KEY]).toBe('100000')
    expect(o.notify).not.toHaveBeenCalled()
  })
  it('30초 안에 또 실패하면 새로고침 없이 안내만 한다(무한 새로고침 방지)', () => {
    const o = mk({ storage: mkStorage({ [RELOAD_KEY]: '90000' }) })
    expect(recoverFromChunkError(o)).toBe('notify-loop')
    expect(o.reload).not.toHaveBeenCalled(); expect(o.notify).toHaveBeenCalled()
  })
  it('30초가 지나면 다시 새로고침한다', () => {
    const o = mk({ storage: mkStorage({ [RELOAD_KEY]: '60000' }) })
    expect(recoverFromChunkError(o)).toBe('reload')
  })
  it('업로드 중이면 새로고침을 미루고 안내만 한다(시각도 남기지 않는다)', () => {
    const o = mk({ isUploading: () => true })
    expect(recoverFromChunkError(o)).toBe('notify-upload')
    expect(o.reload).not.toHaveBeenCalled(); expect(o.storage.m[RELOAD_KEY]).toBeUndefined()
  })
  it('vite:preloadError 는 기본 동작을 막고 복구를 실행한다', () => {
    const o = mk()
    const off = installChunkErrorRecovery(window, o)
    const ev = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(o.reload).toHaveBeenCalledTimes(1)
    off()
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
    expect(o.reload).toHaveBeenCalledTimes(1)
  })
})
