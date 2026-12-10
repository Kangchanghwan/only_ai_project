import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import i18n from '../../i18n/index.js'
import DevicesStrip from './DevicesStrip.vue'

const dev = (n, extra = {}) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome', ...extra })
const g = { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: { states: ref({}), invite() {}, cancel() {}, confirm() {}, incoming: ref(null), open() {} } } }
const orig = Element.prototype.getBoundingClientRect
afterEach(() => { Element.prototype.getBoundingClientRect = orig })

/** 보이는 폭 300px, 카드는 100px씩 가로로 늘어선 것처럼 레이아웃을 흉내 낸다 */
function mockLayout(w, { scrollLeft = 0, scrollWidth = 900 } = {}) {
  const sc = w.get('[data-testid="devices-chips"]').element
  Object.defineProperty(sc, 'clientWidth', { value: 300, configurable: true })
  Object.defineProperty(sc, 'scrollWidth', { value: scrollWidth, configurable: true })
  sc.scrollLeft = scrollLeft
  Element.prototype.getBoundingClientRect = function () {
    if (this === sc) return { left: 0, right: 300, top: 0, bottom: 100, width: 300, height: 100 }
    const kids = [...sc.querySelectorAll('[data-testid="device-chip"]')]
    const i = kids.indexOf(this)
    if (i >= 0) { const l = i * 100 - sc.scrollLeft; return { left: l, right: l + 84, top: 0, bottom: 100, width: 84, height: 100 } }
    return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }
  }
  return sc
}

describe('DevicesStrip 내 카드', () => {
  it('내 기기는 항상 첫 카드, 코랄 2px 테두리 + 나 표시, 연결 버튼 없음', () => {
    const w = mount(DevicesStrip, { props: { me: dev(9), devices: [dev(1), dev(2)] }, global: g })
    const cards = w.findAll('[data-testid="device-chip"]')
    expect(cards).toHaveLength(3)
    expect(cards[0].attributes('data-me')).toBe('true')
    expect(cards[0].classes()).toContain('border-2')
    expect(cards[0].classes()).toContain('border-primary')
    expect(cards[0].get('[data-testid="me-label"]').text()).toBe('나')
    expect(cards[0].find('[data-testid="pair-invite-button"]').exists()).toBe(false)
    expect(cards[0].find('[data-testid="chip-spacer"]').exists()).toBe(true) // 카드 높이를 맞추는 빈 자리
    expect(cards[1].find('[data-testid="pair-invite-button"]').exists()).toBe(true)
    const kids = [...w.get('[data-testid="devices-chips"]').element.children]
    expect(kids[kids.length - 1].getAttribute('data-testid')).toBe('devices-connect')
  })
  it('me가 없으면 내 카드는 없다', () => {
    const w = mount(DevicesStrip, { props: { devices: [dev(1)] }, global: g })
    expect(w.find('[data-me="true"]').exists()).toBe(false)
  })
})

describe('DevicesStrip 더 보기 상자', () => {
  const mk = async () => {
    const w = mount(DevicesStrip, { props: { me: dev(9), devices: [dev(1), dev(2), dev(3), dev(4)] }, global: g, attachTo: document.body })
    return w
  }
  it('가려진 기기 카드 수(+N, 기기 연결 카드 제외)를 세어 오른쪽에 보이고 aria-label이 붙는다', async () => {
    const w = await mk()
    const sc = mockLayout(w)
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    // 카드 5장: 오른쪽 끝이 84,184,284 는 보이고(<=301) 384,484 는 가려진다 → 2
    const box = w.get('[data-testid="devices-more"]')
    expect(box.text()).toContain('+2')
    expect(box.attributes('aria-label')).toBe('기기 2대 더 보기')
    expect(box.classes()).toContain('min-h-[44px]')
    w.unmount()
  })
  it('누르면 끝까지 부드럽게 스크롤한다', async () => {
    const w = await mk()
    const sc = mockLayout(w)
    sc.scrollTo = vi.fn()
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    await w.get('[data-testid="devices-more"]').trigger('click')
    expect(sc.scrollTo).toHaveBeenCalledWith({ left: 900, behavior: 'smooth' })
    w.unmount()
  })
  it('부드러운 스크롤이 중간에 멈춰도 끝에 닿을 때까지 다시 보낸다', async () => {
    vi.useFakeTimers()
    const w = await mk()
    const sc = mockLayout(w)
    const calls = []
    sc.scrollTo = vi.fn((o) => { calls.push(o.behavior); if (o.behavior === 'auto') sc.scrollLeft = 600 }) // smooth는 중간에 멈춘 것처럼 무시
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    await w.get('[data-testid="devices-more"]').trigger('click')
    vi.advanceTimersByTime(1500)
    expect(calls[0]).toBe('smooth')
    expect(calls).toContain('auto')
    expect(sc.scrollLeft).toBe(600)
    w.unmount()
    vi.useRealTimers()
  })
  it('상자 배경은 테마와 무관하게 짙은 남색(#0B1F4D) + 흰 글자', async () => {
    const w = await mk()
    mockLayout(w).dispatchEvent(new Event('scroll'))
    await nextTick()
    const c = w.get('[data-testid="devices-more"]').classes().join(' ')
    expect(c).toContain('bg-[#0B1F4D]'); expect(c).toContain('text-white'); expect(c).toContain('border-white/70')
    w.unmount()
  })
  it('끝까지 스크롤되면 상자는 사라진다', async () => {
    const w = await mk()
    const sc = mockLayout(w)
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(w.find('[data-testid="devices-more"]').exists()).toBe(true)
    sc.scrollLeft = 600 // 600 + 300 >= 900
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(w.find('[data-testid="devices-more"]').exists()).toBe(false)
    w.unmount()
  })
  it('넘치지 않으면 상자가 없다', async () => {
    const w = mount(DevicesStrip, { props: { devices: [dev(1)] }, global: g, attachTo: document.body })
    const sc = mockLayout(w, { scrollWidth: 300 })
    sc.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(w.find('[data-testid="devices-more"]').exists()).toBe(false)
    w.unmount()
  })
})
