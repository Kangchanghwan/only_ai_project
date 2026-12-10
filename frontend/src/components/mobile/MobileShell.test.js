import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import MobileShell from './MobileShell.vue'
import Composer from './Composer.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })
afterEach(() => vi.useRealTimers())

describe('모바일 공유 버튼: 한 번 탭으로 전송', () => {
  it('공유 버튼 mousedown은 기본 동작을 막아 입력 포커스를 유지한다', async () => {
    const w = mount(Composer, { global: { plugins: [i18n] } })
    await w.get('[data-testid="text-input"]').setValue('hi')
    const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    w.get('[data-testid="text-share-button"]').element.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    await w.get('[data-testid="mobile-compose-form"]').trigger('submit')
    expect(w.emitted('share-text')[0][0].content).toBe('hi')
  })
  it('placeholder는 짧은 한 줄이다', () => {
    const w = mount(Composer, { global: { plugins: [i18n] } })
    expect(w.get('[data-testid="text-input"]').attributes('placeholder')).toBe('입력하거나 붙여넣기')
  })
  it('입력 blur 직후에는 하단 메뉴를 바로 되살리지 않는다(350ms 뒤)', async () => {
    vi.useFakeTimers()
    const w = mount(MobileShell, { global: { plugins: [i18n] } })
    const nav = () => ({ isVisible: () => w.get('[data-testid="bottom-nav"]').element.style.display !== 'none' })
    const input = w.get('[data-testid="text-input"]')
    await input.trigger('focus')
    expect(nav().isVisible()).toBe(false)
    await input.trigger('blur')
    expect(nav().isVisible()).toBe(false)
    vi.advanceTimersByTime(400)
    await w.vm.$nextTick()
    expect(nav().isVisible()).toBe(true)
  })
  it('비밀번호 걸기는 라벨이 있는 메뉴 행이고 켜짐/꺼짐을 보인다', async () => {
    const w = mount(Composer, { attachTo: document.body, global: { plugins: [i18n] } })
    await w.get('[data-testid="composer-plus"]').trigger('click')
    const row = w.get('[data-testid="menu-lock"]')
    expect(row.text()).toContain('비밀번호 걸기')
    expect(w.get('[data-testid="menu-lock-state"]').text()).toBe('꺼짐')
    w.unmount()
  })
})

import RoomBar from './RoomBar.vue'
import RoomsTab from './RoomsTab.vue'
describe('방 이름 앞 아바타', () => {
  const id = (n) => ({ identity: { adj: 0, animal: n, suffix: 1 } })
  it('RoomBar: 최대 3개 겹침 + N, 혼자면 회색 방 아이콘', () => {
    const many = mount(RoomBar, { props: { label: 'x', others: [id(0), id(1), id(2), id(3), id(4)] }, global: { plugins: [i18n] } })
    expect(many.findAll('[data-testid="room-avatar"]').length).toBe(3)
    expect(many.find('[data-testid="room-avatars-more"]').exists()).toBe(false)
    expect(many.find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(true)
    const alone = mount(RoomBar, { props: { label: 'x', others: [] }, global: { plugins: [i18n] } })
    expect(alone.find('[data-testid="room-avatars-empty"]').exists()).toBe(true)
  })
  it('RoomsTab: 행마다 아바타/방 아이콘이 있고 색 네모는 없다', () => {
    const w = mount(RoomsTab, { props: { rows: [{ roomId: 'a', label: 'A', members: [id(1)], online: 1, connected: true }], ipMembers: [], globalMembers: [id(2)] }, global: { plugins: [i18n] } })
    expect(w.findAll('[data-testid="room-avatars"]').length).toBe(3)
    expect(w.find('span.w-3.h-3').exists()).toBe(false)
  })
})

import RoomAvatars from '../RoomAvatars.vue'
describe('RoomAvatars 모바일 모드(ellipsis + fixed)', () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ identity: { adj: 0, animal: i, suffix: 1 } }))
  const mountM = (n, extra = {}) => mount(RoomAvatars, { props: { members: mk(n), size: 'xs', overflow: 'ellipsis', fixed: true, ...extra } })
  it('…은 3개 초과일 때만, +N 원은 없다', () => {
    for (const n of [0, 1, 3]) expect(mountM(n).find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(false)
    const w = mountM(5)
    expect(w.find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="room-avatar"]').length).toBe(3)
    expect(w.find('[data-testid="room-avatars-more"]').exists()).toBe(false)
  })
  it('칸 폭은 0/1/3/5대에서 같다', () => {
    const widths = [0, 1, 3, 5].map((n) => mountM(n).get('[data-testid="room-avatars"]').attributes('style'))
    expect(new Set(widths).size).toBe(1)
    expect(widths[0]).toMatch(/width: \d+px/)
  })
  it('기본(데스크톱)은 그대로 +N 원이고 폭 고정이 없다', () => {
    const w = mount(RoomAvatars, { props: { members: mk(5) } })
    expect(w.get('[data-testid="room-avatars-more"]').text()).toBe('+2')
    expect(w.find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(false)
    expect(w.get('[data-testid="room-avatars"]').attributes('style')).toBeUndefined()
  })
})
