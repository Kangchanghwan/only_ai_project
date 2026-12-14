import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import DevicesSheet from './DevicesSheet.vue'
import MobileShell from './MobileShell.vue'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'

const dev = (n, extra = {}) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome', ...extra })
const ctx = (states = {}) => ({ states: ref(states), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() })
const gl = (c) => ({ plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: c } })
const mk = (props, c = ctx()) => ({ w: mount(DevicesSheet, { props: { open: true, ...props }, global: gl(c), attachTo: document.body }), c })

describe('DevicesSheet', () => {
  it('제목에 전체 기기 수(나 포함), 내 기기가 첫 줄(코랄 2px + 나, 연결 버튼 없음)', () => {
    const { w } = mk({ me: dev(9), devices: [dev(1), dev(2)] })
    expect(w.get('[data-testid="devices-sheet-title"]').text()).toBe('연결된 기기 3대')
    const rows = w.findAll('[data-testid="device-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[0].attributes('data-me')).toBe('true')
    expect(rows[0].classes()).toEqual(expect.arrayContaining(['border-2', 'border-primary']))
    expect(rows[0].get('[data-testid="me-label"]').text()).toBe('나')
    expect(rows[0].find('[data-testid="pair-invite-button"]').exists()).toBe(false)
    expect(rows[1].get('[data-testid="chip-sub"]').text()).toMatch(/Mac/)
    w.unmount()
  })
  it('연결은 pair.invite(device), 같은 방이면 열기(pair.open), 확인 중이면 취소 (N초)', async () => {
    const d1 = dev(1)
    const { w, c } = mk({ devices: [d1, dev(2), dev(3)] }, ctx({ s2: { state: 'paired', roomId: 'r1' }, s3: { state: 'pending', sessionId: 'x1', expiresAt: Date.now() + 9000 } }))
    const rows = w.findAll('[data-testid="device-row"]')
    await rows[0].get('[data-testid="pair-invite-button"]').trigger('click')
    expect(c.invite).toHaveBeenCalledWith(d1)
    expect(rows[0].get('[data-testid="pair-invite-button"]').classes()).toContain('min-h-[44px]')
    await rows[1].get('[data-testid="pair-open-button"]').trigger('click')
    expect(c.open).toHaveBeenCalledWith('r1')
    const cancel = rows[2].get('[data-testid="card-cancel"]')
    expect(cancel.text()).toMatch(/^취소\s*\(\d+초\)$/)
    await cancel.trigger('click')
    expect(c.cancel).toHaveBeenCalledWith('x1')
    w.unmount()
  })
  it('연결 버튼은 "연결하기"(aria: 이름에게 연결 요청하기), 대기 중에는 "수락 기다리는 중" 줄과 취소 (N초)', async () => {
    const { w } = mk({ devices: [dev(1), dev(2)] }, ctx({ s2: { state: 'pending', sessionId: 'q', expiresAt: Date.now() + 9000 } }))
    const rows = w.findAll('[data-testid="device-row"]')
    const btn = rows[0].get('[data-testid="pair-invite-button"]')
    expect(btn.text()).toBe('연결하기')
    expect(btn.attributes('aria-label')).toMatch(/.+에게 연결 요청하기$/)
    expect(rows[1].get('[data-testid="chip-waiting"]').text()).toBe('수락 기다리는 중')
    expect(rows[1].find('[data-testid="chip-sub"]').exists()).toBe(false) // 같은 자리에서 바뀌어 줄 수가 늘지 않는다
    expect(rows[1].get('[data-testid="card-cancel"]').text()).toMatch(/^취소\s*\(\d+초\)$/)
    w.unmount()
  })
  it('비공개 방(pairable=false)에서는 연결 버튼이 없다', () => {
    const { w } = mk({ devices: [dev(1)], pairable: false })
    expect(w.find('[data-testid="pair-invite-button"]').exists()).toBe(false)
    w.unmount()
  })
  it('휴대폰 초대 버튼은 목록 뒤(마지막)에 있고 connect를 올린다', async () => {
    const { w } = mk({ me: dev(9), devices: [dev(1)] })
    const list = w.get('[data-testid="devices-list"]').element
    const btn = w.get('[data-testid="devices-connect"]')
    expect(list.contains(btn.element)).toBe(false)
    expect(list.compareDocumentPosition(btn.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await btn.trigger('click')
    expect(w.emitted('connect')).toHaveLength(1)
    w.unmount()
  })
  it('닫기 버튼 · 배경 탭 · Esc로 닫힌다', async () => {
    const { w } = mk({ devices: [dev(1)] })
    await w.get('[data-testid="devices-sheet-close"]').trigger('click')
    await w.get('[data-testid="devices-sheet"]').trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('close')).toHaveLength(3)
    w.unmount()
  })
  it('MobileShell: 헤더 아바타 버튼으로 열고, 휴대폰 초대는 창을 닫고 invite-qr, 띠(DevicesStrip)는 없다', async () => {
    const w = mount(MobileShell, { props: { others: [dev(1)], meDevice: dev(9) }, global: gl(ctx()), attachTo: document.body })
    expect(w.find('[data-testid="devices-strip"]').exists()).toBe(false)
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(false)
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(true)
    expect(document.body.classList.contains('ms-sheet-open')).toBe(true)
    await w.get('[data-testid="devices-connect"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(1)
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(false)
    expect(document.body.classList.contains('ms-sheet-open')).toBe(false)
    w.unmount()
  })
  it('기기 목록·다른 네트워크 목록은 한 스크롤 영역 안에 있고, 위 내 기기 카드는 줄지 않는다', () => {
    const many = Array.from({ length: 12 }, (_, i) => dev(i + 1))
    const { w } = mk({ me: dev(99), devices: many })
    const scroll = w.get('[data-testid="devices-scroll"]')
    expect(scroll.classes()).toEqual(expect.arrayContaining(['flex-1', 'min-h-0', 'overflow-y-auto']))
    expect(scroll.find('[data-testid="devices-list"]').exists()).toBe(true)
    expect(w.get('[data-testid="devices-sheet"]').classes()).toContain('flex-col')
    w.unmount()
  })
})

import { sortByRecent } from '../../utils/devices'
describe('시트 정렬', () => {
  it('sortByRecent: joinedAt 내림차순, 원본 배열 유지', () => {
    const src = [{ socketId: 'a', joinedAt: 1 }, { socketId: 'b', joinedAt: 3 }, { socketId: 'c', joinedAt: 2 }]
    expect(sortByRecent(src).map((d) => d.socketId)).toEqual(['b', 'c', 'a'])
    expect(src.map((d) => d.socketId)).toEqual(['a', 'b', 'c'])
  })
})
