import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import FileCard from '../../components/items/FileCard.vue'
import LockedFileCard from '../../components/items/LockedFileCard.vue'

afterEach(() => vi.useRealTimers())

describe('파일의 "N분 전"', () => {
  it.each([['일반 파일', FileCard, false], ['잠긴 파일', LockedFileCard, true]])('%s: 가만히 두어도 시간이 바뀌고, 사라지면 시계가 멈춘다', async (_n, C, locked) => {
    vi.useFakeTimers()
    const file = { name: 'a.jpg', size: 9, roomId: 'r', created: Date.now() - 80000, url: 'http://x/a', locked }
    const w = mount(C, { props: { file, scope: 'ip' }, global: { plugins: [i18n] } })
    expect(w.text()).toContain('1분 전')
    await vi.advanceTimersByTimeAsync(7 * 60000)
    expect(w.text()).toContain('8분 전')
    w.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
