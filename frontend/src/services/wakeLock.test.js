import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick, ref } from 'vue'

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('전송 중 화면 유지', () => {
  let api
  let active
  let visibility
  beforeEach(async () => {
    vi.resetModules()
    active = 0
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true })
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: vi.fn(async () => {
          active += 1
          const listeners = []
          const s = { addEventListener: (_, fn) => listeners.push(fn), release: async () => { if (s.off) return; s.off = true; active -= 1; listeners.forEach((f) => f()) } }
          api.last = s
          return s
        })
      }
    })
    api = await import('./wakeLock.js').then((m) => ({ ...m }))
  })

  it('겹친 전송은 마지막이 끝날 때 놓는다', async () => {
    const a = api.holdScreen()
    const b = api.holdScreen()
    await tick()
    expect(active).toBe(1)
    a(); a()
    await tick()
    expect(active).toBe(1)
    b()
    await tick()
    expect(active).toBe(0)
  })

  it('요청하는 사이에 끝나도 켜진 채로 남지 않는다', async () => {
    api.holdScreen()()
    await tick()
    expect(active).toBe(0)
  })

  it('실패해도 놓는다', async () => {
    await expect(api.withScreenOn(async () => { throw new Error('x') })).rejects.toThrow('x')
    await tick()
    expect(active).toBe(0)
  })

  it('다른 앱에 다녀오면 다시 잡는다', async () => {
    const release = api.holdScreen()
    await tick()
    visibility = 'hidden'
    await api.last.release()
    expect(active).toBe(0)
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await tick()
    expect(active).toBe(1)
    release()
    await tick()
    expect(active).toBe(0)
  })

  it('진행 카드가 있을 때만 켜 둔다', async () => {
    const uploads = ref(new Map())
    const stop = api.keepScreenOnWhileUploading(uploads)
    uploads.value = new Map([['a', { status: 'uploading' }]])
    await nextTick(); await tick()
    expect(active).toBe(1)
    uploads.value = new Map([['a', { status: 'failed' }]])
    await nextTick(); await tick()
    expect(active).toBe(0)
    uploads.value = new Map([['b', { status: 'uploading' }]])
    await nextTick(); await tick()
    expect(active).toBe(1)
    stop()
    await tick()
    expect(active).toBe(0)
  })

  it('지원하지 않는 브라우저에서도 전송은 그대로 한다', async () => {
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true })
    expect(await api.withScreenOn(async () => 'ok')).toBe('ok')
  })
})
