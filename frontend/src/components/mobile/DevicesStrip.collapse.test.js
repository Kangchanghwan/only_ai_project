import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import DevicesStrip from './DevicesStrip.vue'
import MobileShell from './MobileShell.vue'

const dev = (n) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome' })
const g = { plugins: [i18n] }
afterEach(() => vi.useRealTimers())

describe('DevicesStrip 접힌 줄', () => {
  it('접히면 겹친 아바타(최대 5, 내 아바타 첫째·코랄 링) + 기기 N대(나 포함) + 펼치기', async () => {
    const w = mount(DevicesStrip, { props: { me: dev(9), devices: [1, 2, 3, 4, 5, 6].map(dev), collapsed: true }, global: g })
    const av = w.findAll('[data-testid="mini-avatar"]')
    expect(av).toHaveLength(5)
    expect(av[0].attributes('data-me')).toBe('true')
    expect(av[0].classes()).toContain('ring-primary')
    expect(w.get('[data-testid="devices-total"]').text()).toBe('기기 7대')
    const btn = w.get('[data-testid="devices-expand"]')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(btn.attributes('aria-label')).toBe('기기 목록 펼치기')
    expect(btn.text()).toContain('펼치기')
    await btn.trigger('click')
    expect(w.emitted('expand')).toHaveLength(1)
  })
  it('접힘 상태에서 펼친 줄은 inert(접근성·탭 순서에서 빠짐)', () => {
    const w = mount(DevicesStrip, { props: { devices: [dev(1)], collapsed: true }, global: g })
    expect(w.get('.strip-rows').attributes('aria-hidden')).toBe('true')
    expect(w.get('.strip-rows').element.inert).toBe(true)
  })
})

describe('MobileShell 피드 스크롤에 따른 접기/펴기', () => {
  const setup = () => {
    vi.useFakeTimers()
    const w = mount(MobileShell, { props: { others: [dev(1)], meDevice: dev(9) }, global: g, attachTo: document.body })
    const feed = w.get('[data-testid="mobile-feed"]').element
    Object.defineProperty(feed, 'scrollHeight', { value: 2000, configurable: true })
    Object.defineProperty(feed, 'clientHeight', { value: 500, configurable: true })
    const scrollTo = async (top) => { feed.scrollTop = top; feed.dispatchEvent(new Event('scroll')); await w.vm.$nextTick() }
    const state = () => w.get('[data-testid="devices-strip"]').attributes('data-collapsed')
    return { w, scrollTo, state }
  }
  it('40px 넘게 내리면 접고, 8px 아래로 올라오면 펴며, 그 사이(히스테리시스)에서는 유지한다', async () => {
    const { w, scrollTo, state } = setup()
    await scrollTo(30); expect(state()).toBe('false')
    await scrollTo(60); expect(state()).toBe('true')
    vi.advanceTimersByTime(400)
    await scrollTo(20); expect(state()).toBe('true') // 8~40 사이는 그대로
    await scrollTo(5); expect(state()).toBe('false')
    w.unmount()
  })
  it('접히며 생기는 scrollTop 변화로 바로 다시 펴지지 않는다(300ms 판정 중지)', async () => {
    const { w, scrollTo, state } = setup()
    await scrollTo(60); expect(state()).toBe('true')
    await scrollTo(0) // 레이아웃 변화로 scrollTop이 0으로 튄 상황
    expect(state()).toBe('true')
    vi.advanceTimersByTime(400)
    await scrollTo(0)
    expect(state()).toBe('false') // 진짜 맨 위로 온 뒤에는 펴진다
    w.unmount()
  })
  it('접힌 줄을 누르면 펴지고, 다음에 내릴 때까지 펴진 채로 있다', async () => {
    const { w, scrollTo, state } = setup()
    await scrollTo(60); expect(state()).toBe('true')
    vi.advanceTimersByTime(400)
    await w.get('[data-testid="devices-expand"]').trigger('click')
    expect(state()).toBe('false')
    vi.advanceTimersByTime(400)
    await scrollTo(55); expect(state()).toBe('false') // 위로 올림(감소)이라 접지 않음
    await scrollTo(90); expect(state()).toBe('true') // 다시 내리면 접힘
    w.unmount()
  })
  it('스크롤 여유가 적으면 접지 않는다(접으면 오히려 맨 위로 튀는 목록)', async () => {
    const { w, scrollTo, state } = setup()
    Object.defineProperty(w.get('[data-testid="mobile-feed"]').element, 'scrollHeight', { value: 560, configurable: true })
    await scrollTo(60); expect(state()).toBe('false')
    w.unmount()
  })
})
