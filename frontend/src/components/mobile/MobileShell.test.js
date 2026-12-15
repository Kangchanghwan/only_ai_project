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
  it('입력 포커스만으로는 하단 메뉴를 숨기지 않는다(키보드 없는 환경)', async () => {
    const w = mount(MobileShell, { global: { plugins: [i18n] } })
    await w.get('[data-testid="text-input"]').trigger('focus')
    expect(w.get('[data-testid="bottom-nav"]').element.style.display).not.toBe('none')
  })
  describe('키보드 감지(포커스 + 150px 이상 축소)', () => {
    const setup = () => {
      const listeners = []
      const vv = { height: 800, scale: 1, addEventListener: (_, f) => listeners.push(f), removeEventListener: () => {} }
      const prev = Object.getOwnPropertyDescriptor(window, 'visualViewport')
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
      const ih = window.innerHeight
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
      const w = mount(MobileShell, { attachTo: document.body, global: { plugins: [i18n] } })
      const display = () => w.get('[data-testid="bottom-nav"]').element.style.display
      const fire = async () => { listeners.forEach((f) => f()); await w.vm.$nextTick() }
      const cleanup = () => {
        w.unmount()
        Object.defineProperty(window, 'innerHeight', { value: ih, configurable: true })
        if (prev) Object.defineProperty(window, 'visualViewport', prev); else delete window.visualViewport
      }
      return { w, vv, display, fire, cleanup }
    }
    it('포커스 없이 창이 작아지면 메뉴는 계속 보인다(재기준)', async () => {
      const { vv, display, fire, cleanup } = setup()
      vv.height = 400; Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true }); await fire()
      expect(display()).not.toBe('none')
      vv.height = 300; await fire()
      expect(display()).not.toBe('none')
      cleanup()
    })
    it('핀치 줌(scale>1)이면 포커스가 있어도 보인다', async () => {
      const { w, vv, display, fire, cleanup } = setup()
      w.get('[data-testid="text-input"]').element.focus()
      vv.scale = 2; vv.height = 400; await fire()
      expect(display()).not.toBe('none')
      cleanup()
    })
    it('입력 포커스 + 300px 축소면 숨기고, 블러하면 다시 보인다', async () => {
      vi.useFakeTimers()
      const { w, vv, display, fire, cleanup } = setup()
      const input = w.get('[data-testid="text-input"]').element
      input.focus(); await fire()
      expect(display()).not.toBe('none')
      vv.height = 500; await fire()
      expect(display()).toBe('none')
      vv.height = 700; await fire()
      expect(display()).not.toBe('none') // 100px: 키보드 아님
      vv.height = 500; await fire()
      expect(display()).toBe('none')
      input.blur(); await w.vm.$nextTick()
      expect(display()).not.toBe('none')
      vi.runAllTimers(); vv.height = 800; await fire()
      expect(display()).not.toBe('none')
      vi.useRealTimers()
      cleanup()
    })
  })
  it('[+] 메뉴에는 잠금 항목이 없다', async () => {
    const w = mount(Composer, { attachTo: document.body, global: { plugins: [i18n] } })
    await w.get('[data-testid="composer-plus"]').trigger('click')
    expect(w.find('[data-testid="menu-lock"]').exists()).toBe(false)
    expect(w.get('[data-testid="composer-menu"]').text()).not.toContain('비밀번호')
    w.unmount()
  })
})

import RoomBar from './RoomBar.vue'
import RoomsTab from './RoomsTab.vue'
describe('방 이름 앞 아바타', () => {
  const id = (n) => ({ identity: { adj: 0, animal: n, suffix: 1 } })
  it('RoomsTab 행: 아바타 대신 방 종류 대표 아이콘(내 방 사람, 같은 네트워크 와이파이, 전체 공유 지구)', () => {
    const rows = [{ roomId: 'a', label: 'A', members: [id(0), id(1), id(2), id(3), id(4)], online: 5, connected: true }, { roomId: 'b', label: 'B', members: [], online: 0, connected: true }]
    const w = mount(RoomsTab, { props: { rows }, global: { plugins: [i18n] } })
    expect(w.findAll('[data-testid="rooms-row-icon"]').map((x) => x.attributes('data-kind'))).toEqual(['private', 'private', 'ip', 'global'])
    expect(w.findAll('[data-testid="rooms-row-private"]')[0].find('[data-testid="icon-people"]').exists()).toBe(true)
    expect(w.get('[data-testid="rooms-row-ip"]').find('[data-testid="icon-wifi"]').exists()).toBe(true)
    expect(w.get('[data-testid="rooms-row-global"]').find('[data-testid="icon-globe"]').exists()).toBe(true)
  })
  it('RoomsTab: 기기 아바타 뱃지와 색 네모는 없다', () => {
    const w = mount(RoomsTab, { props: { rows: [{ roomId: 'a', label: 'A', members: [id(1)], online: 1, connected: true }] }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="room-avatars"]').exists()).toBe(false)
    expect(w.find('[data-testid="room-avatar"]').exists()).toBe(false)
    expect(w.find('span.w-3.h-3').exists()).toBe(false)
  })
})

import RoomAvatars from '../room/RoomAvatars.vue'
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

import BottomNav from './BottomNav.vue'
import SettingsTab from './SettingsTab.vue'
describe('탭 머리줄 아이콘 = 하단 내비 아이콘', () => {
  const g = { plugins: [i18n] }
  const dOf = (w, sel) => w.get(`${sel} [data-nav-icon]`).get('path').attributes('d')
  it('공유·방·설정 머리줄이 하단 내비와 같은 아이콘, 같은 높이 클래스를 쓴다', () => {
    const nav = mount(BottomNav, { props: { tab: 'share' }, global: g })
    const navD = (id) => nav.get(`[data-testid="nav-${id}"] path`).attributes('d')
    const bar = mount(RoomBar, { props: { label: 'x' }, global: g })
    const rooms = mount(RoomsTab, { props: { rows: [] }, global: g })
    const settings = mount(SettingsTab, { global: g })
    // 공유 탭 머리줄 아이콘은 방 종류 아이콘(기본 = 같은 네트워크 와이파이)으로 바뀌었다
    expect(bar.get('[data-testid="header-icon"]').find('[data-testid="icon-wifi"]').exists()).toBe(true)
    expect(rooms.get('[data-testid="page-title"] path').attributes('d')).toBe(navD('rooms'))
    expect(settings.get('[data-testid="page-title"] path').attributes('d')).toBe(navD('settings'))
    expect(bar.find('img').exists()).toBe(false)
    for (const el of [bar.get('[data-testid="room-bar"]'), rooms.get('[data-testid="page-title"]'), settings.get('[data-testid="page-title"]')]) {
      expect(el.classes()).toContain('min-h-[52px]'); expect(el.classes()).toContain('px-4'); expect(el.classes()).toContain('gap-2')
    }
  })
})

describe('RoomBar 머리줄', () => {
  it('방 이름은 글자뿐(바꾸기·도움말 버튼 없음), 오른쪽은 기기 아바타 한 버튼', async () => {
    const bar = mount(RoomBar, { props: { label: '같은 네트워크', me: { socketId: 'm', identity: { adj: 0, animal: 1, suffix: 1 } }, others: [{ socketId: 'a', identity: { adj: 0, animal: 2, suffix: 1 } }] }, global: { plugins: [i18n] } })
    expect(bar.get('[data-testid="room-bar-name"]').text()).toBe('같은 네트워크')
    expect(bar.get('[data-testid="room-bar-switch"]').attributes('aria-label')).toBe('방 바꾸기')
    expect(bar.find('[data-testid="room-bar-chevron"]').exists()).toBe(false)
    expect(bar.find('[data-testid="room-bar-help"]').exists()).toBe(false)
    expect(bar.text()).not.toContain('?')
    const btn = bar.get('[data-testid="room-bar-devices-button"]')
    expect(btn.attributes('aria-label')).toBe('기기 목록 보기')
    expect(bar.get('#room-devices-count').text()).toBe('연결된 기기 2대')
    expect(btn.classes()).toContain('min-h-[44px]')
    const av = bar.findAll('[data-testid="room-avatar"]')
    expect(av).toHaveLength(2)
    expect(av[0].classes()).toContain('ring-primary')
    await btn.trigger('click')
    expect(bar.emitted('devices')).toHaveLength(1)
  })
  it('아바타는 방 목록과 같은 RoomAvatars: 최대 5개 + …, 숫자 없음, 내 아바타 첫째(코랄 링)', () => {
    const others = Array.from({ length: 8 }, (_, i) => ({ socketId: `s${i}`, identity: { adj: 0, animal: i, suffix: 1 } }))
    const bar = mount(RoomBar, { props: { label: 'x', me: { socketId: 'm', identity: { adj: 0, animal: 9, suffix: 1 } }, others }, global: { plugins: [i18n] } })
    const av = bar.findAll('[data-testid="room-avatar"]')
    expect(av).toHaveLength(5)
    expect(av[0].classes()).toContain('ring-primary')
    expect(av[1].classes()).not.toContain('ring-primary')
    expect(bar.find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(true)
    expect(bar.find('[data-testid="header-total"]').exists()).toBe(false)
    expect(bar.find('[data-testid="room-avatars-more"]').exists()).toBe(false)
    expect(bar.get('[data-testid="room-bar-devices-button"]').attributes('aria-label')).toBe('기기 목록 보기')
  })
})

describe('viewport 메타', () => {
  it('index.html은 interactive-widget=resizes-content를 쓴다 (키보드가 열려도 화면을 통째로 밀지 않는다)', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('index.html', 'utf8')).toContain('interactive-widget=resizes-content')
  })
})
