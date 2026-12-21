import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import MobileShell from './MobileShell.vue'
import RoomBar from './RoomBar.vue'
import PhoneConnectSheet from '../sheets/PhoneConnectSheet.vue'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import '../sheets/HelpModal.vue' // 지연 불러오기(defineAsyncComponent)가 테스트에서 바로 풀리도록 미리 불러 둔다

const dev = (n) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome' })
const pairCtx = { states: ref({}), invite: () => {}, cancel: () => {}, confirm: () => {}, incoming: ref(null), open: () => {} }
const mk = (props) => mount(MobileShell, { props: { meDevice: dev(9), ...props }, attachTo: document.body, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: pairCtx } } })

describe('모바일 초대 입구', () => {
  it('같은 네트워크 + 나 혼자 + 항목 0개: 카드 + 머리줄 칩, 칩 누르면 초대 시트(invite-qr)', async () => {
    const w = mk({ inviteMode: 'ip', showEmpty: true })
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(true)
    expect(w.get('[data-testid="invite-card-title"]').text()).toBe('다른 기기를 불러오세요')
    expect(w.get('[data-testid="invite-card-hint"]').text()).toMatch(/clipboardapp\.org/)
    expect(w.find('[data-testid="room-bar-invite-chip"]').exists()).toBe(true)
    expect(w.find('[data-testid="room-bar-devices-button"]').exists()).toBe(false)
    await w.get('[data-testid="room-bar-invite-chip"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(1)
    await w.get('[data-testid="invite-card-qr"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(2)
    await w.get('[data-testid="invite-card-share"]').trigger('click')
    expect(w.emitted('invite-share')).toHaveLength(1)
    w.unmount()
  })
  it('항목이 있으면 카드 없음(칩은 유지), 다른 기기가 있으면 둘 다 없음 + 기존 아바타', () => {
    const a = mk({ inviteMode: 'ip', showEmpty: false })
    expect(a.find('[data-testid="invite-card"]').exists()).toBe(false)
    expect(a.find('[data-testid="room-bar-invite-chip"]').exists()).toBe(true)
    a.unmount()
    const b = mk({ inviteMode: 'ip', showEmpty: true, others: [dev(1)] })
    expect(b.find('[data-testid="invite-card"]').exists()).toBe(false)
    expect(b.find('[data-testid="room-bar-invite-chip"]').exists()).toBe(false)
    expect(b.find('[data-testid="room-bar-devices-button"]').exists()).toBe(true)
    b.unmount()
  })
  it('지정 안 함(null)·1:1·전체 공유(none)에는 칩·카드가 없다', () => {
    for (const inviteMode of [null, 'none']) {
      const w = mk({ inviteMode, showEmpty: true })
      expect(w.find('[data-testid="invite-card"]').exists()).toBe(false)
      expect(w.find('[data-testid="room-bar-invite-chip"]').exists()).toBe(false)
      w.unmount()
    }
  })
  it('그룹 빈 방: 초대 카드는 띄우지 않는다(방 띠에 초대 입구가 있음)', () => {
    const w = mk({ inviteMode: 'group', showEmpty: true, otherRoomId: 'g1' })
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(false)
    expect(w.find('[data-testid="invite-card-share"]').exists()).toBe(false)
    w.unmount()
  })
  it('카드의 "다른 네트워크 기기 N대 보기"는 기기 창을 열고 그 안에 다른 네트워크 칸이 있다', async () => {
    const w = mk({ inviteMode: 'ip', showEmpty: true, otherNetwork: [dev(1), dev(2)], otherMore: 1 })
    expect(w.get('[data-testid="invite-card-others"]').text()).toBe('다른 네트워크 기기 3대 보기')
    expect(w.get('[data-testid="invite-card-others"] [data-testid="icon-chevron"]').attributes('data-dir')).toBe('right')
    await w.get('[data-testid="invite-card-others"]').trigger('click')
    expect(w.get('[data-testid="devices-sheet"]').exists()).toBe(true)
    const list = w.get('[data-testid="devices-scroll"] [data-testid="other-network-list"]')
    expect(list.attributes('data-mode')).toBe('pair')
    expect(w.get('[data-testid="devices-connect"]').text()).toMatch(/다른 기기 초대/)
    w.unmount()
  })
  it('그룹 방 기기 창: 다른 네트워크 칸은 group 모드, 1:1(none)은 하단 초대 버튼이 없다', async () => {
    const g = mk({ inviteMode: 'group', others: [dev(1)], otherNetwork: [dev(5)], otherRoomId: 'g1' })
    await g.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(g.get('[data-testid="other-network-list"]').attributes('data-mode')).toBe('group')
    g.unmount()
    const n = mk({ inviteMode: 'none', others: [dev(1)] })
    await n.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(n.find('[data-testid="devices-connect"]').exists()).toBe(false)
    expect(n.find('[data-testid="other-network-list"]').exists()).toBe(false)
    n.unmount()
  })
  it('기기 창 하단 초대 버튼 → invite-qr', async () => {
    const w = mk({ inviteMode: 'ip', others: [dev(1)] })
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    await w.get('[data-testid="devices-connect"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(1)
    w.unmount()
  })
})

describe('초대 시트(모바일 공유하기)', () => {
  it('PhoneConnectSheet: 안내 줄 + 공유하기, share 호출, 닫힘 상태면 없음', async () => {
    const calls = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { calls.push(d) } })
    const w = mount(PhoneConnectSheet, { props: { open: true, qrUrl: 'https://clipboardapp.org/#q' }, attachTo: document.body, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: pairCtx } } })
    const line = document.body.querySelector('[data-testid="phone-connect-scan-line"]')
    expect(line.querySelector('p').textContent).toBe('폰 카메라로 찍으면 바로 연결돼요')
    expect(line.textContent).toContain('같은 와이파이')
    expect(line.textContent).toContain('1:1 연결 요청이 와요')
    document.body.querySelector('[data-testid="phone-connect-share"]').click()
    await new Promise((r) => setTimeout(r, 0))
    expect(calls[0]).toMatchObject({ title: 'Clipboard Share', url: 'https://clipboardapp.org/#q' })
    w.unmount()
    delete navigator.share
  })
  it('RoomBar: 상단에 "기기 N대" 버튼은 두지 않는다', () => {
    const w = mount(RoomBar, { props: { label: 'x', me: dev(9), others: [dev(1)], inviteChip: true }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="room-bar-devices-count"]').exists()).toBe(false)
  })
  it('RoomBar 칩: 누르면 invite 이벤트', async () => {
    const w = mount(RoomBar, { props: { label: 'x', me: dev(9), inviteChip: true }, global: { plugins: [i18n] } })
    await w.get('[data-testid="room-bar-invite-chip"]').trigger('click')
    expect(w.emitted('invite')).toHaveLength(1)
    expect(w.get('[data-testid="room-bar-invite-chip"]').classes()).toEqual(expect.arrayContaining(['border-primary', 'rounded-none']))
  })
})

describe('모바일 첫 로딩 배치 (CLS)', () => {
  it('emptyPending: 빈 방 배치로 초대 카드까지 그리고(혼자 가정) 하단 입력줄은 없다', () => {
    const w = mk({ inviteMode: 'ip', showEmpty: false, emptyPending: true })
    expect(w.find('[data-testid="mobile-empty"]').exists()).toBe(true)
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(true)
    expect(w.findComponent({ name: 'Composer' }).exists()).toBe(false)
    w.unmount()
  })
  it('emptyPending 이어도 지난번에 다른 기기가 있었다면(expectOthers) 카드를 그리지 않는다', () => {
    const w = mk({ inviteMode: 'ip', showEmpty: false, emptyPending: true, expectOthers: true })
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(false)
    w.unmount()
  })
  it('emptyPending 이 아니면(항목 있는 방) 예전처럼 입력줄이 아래에 있다', () => {
    const w = mk({ inviteMode: 'ip', showEmpty: false, emptyPending: false })
    expect(w.find('[data-testid="mobile-empty"]').exists()).toBe(false)
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('MobileShell 사용법 창 지연 마운트', () => {
  it('처음 열 때까지 HelpModal 을 마운트하지 않고, 열면 불러와 보인다', async () => {
    const { flushPromises } = await import('@vue/test-utils')
    const w = mk({})
    expect(document.querySelector('[data-testid="help-modal"]')).toBeNull()
    await w.get('[data-testid="nav-settings"]').trigger('click')
    await vi.waitFor(() => expect(w.findComponent({ name: 'SettingsTab' }).exists()).toBe(true))
    w.findComponent({ name: 'SettingsTab' }).vm.$emit('open-help')
    await vi.waitFor(() => expect(document.querySelector('[data-testid="help-modal"]')).not.toBeNull())
    w.unmount()
  })
})

describe('모바일 초대 카드: 명단 전 기대 기기', () => {
  it('expectOthers 면 카드·자리를 그리지 않고, 해제되면 카드가 나온다', async () => {
    const w = mk({ inviteMode: 'ip', showEmpty: true, expectOthers: true })
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(false)
    await w.setProps({ expectOthers: false })
    expect(w.find('[data-testid="invite-card"]').exists()).toBe(true)
    const p = mk({ inviteMode: 'ip', showEmpty: false, emptyPending: true, expectOthers: true })
    expect(p.find('[data-testid="invite-card-slot"]').exists()).toBe(false)
    w.unmount(); p.unmount()
  })
})

describe('탭 전환 페이드는 첫 마운트에 없다 (LCP)', () => {
  it('처음에는 tab-fade/nav-fade 가 없고, 탭을 바꾼 뒤에만 붙는다', async () => {
    const w = mk({})
    expect(w.get('[data-testid="tab-share"]').classes()).not.toContain('tab-fade')
    expect(w.get('[data-testid="bottom-nav"]').classes()).not.toContain('nav-fade')
    await w.get('[data-testid="nav-settings"]').trigger('click')
    expect(w.get('[data-testid="tab-share"]').classes()).toContain('tab-fade')
    w.unmount()
  })
  it('BottomNav: 숨겼다가 다시 보일 때부터 nav-fade', async () => {
    const BottomNav = (await import('./BottomNav.vue')).default
    const w = mount(BottomNav, { props: { tab: 'share', hidden: false }, global: { plugins: [i18n] } })
    expect(w.classes()).not.toContain('nav-fade')
    await w.setProps({ hidden: true }); await w.setProps({ hidden: false })
    expect(w.classes()).toContain('nav-fade')
    w.unmount()
  })
})

describe('모바일 초대 카드 표시 알림 (empty_state_view 측정용)', () => {
  it('혼자 + 항목 0개면 invite-card(true), 다른 기기가 있으면 false', () => {
    const a = mk({ inviteMode: 'ip', showEmpty: true })
    expect(a.emitted('invite-card').at(-1)).toEqual([true])
    a.unmount()
    const b = mk({ inviteMode: 'ip', showEmpty: true, others: [dev(1)] })
    expect(b.emitted('invite-card').at(-1)).toEqual([false])
    b.unmount()
    const c = mk({ inviteMode: 'ip', showEmpty: false })
    expect(c.emitted('invite-card').at(-1)).toEqual([false])
    c.unmount()
  })
})
