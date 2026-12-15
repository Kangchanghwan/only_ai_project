import { describe, it, expect, vi, afterEach } from 'vitest'
import { useFolderShare } from './useFolderShare'

// 첫 화면 목록 요청과 /health 가 같은 연결을 두고 다투지 않도록 기본 /health 확인은 잠깐 미룬다
describe('useFolderShare 기능 확인(/health) 지연', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  it('만들자마자는 /health 를 부르지 않고 1초 뒤에 부른다', async () => {
    vi.useFakeTimers()
    const f = vi.fn(async () => ({ json: async () => ({ features: ['folder-share'] }) }))
    vi.stubGlobal('fetch', f)
    useFolderShare({ win: { location: { search: '' }, showDirectoryPicker() {} } })
    await vi.advanceTimersByTimeAsync(500)
    expect(f).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600)
    expect(f).toHaveBeenCalledTimes(1)
  })
})
