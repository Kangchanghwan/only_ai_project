import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import DevicesStrip from './DevicesStrip.vue'
import MobileShell from './MobileShell.vue'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'

const dev = (n, extra = {}) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome', ...extra })
const ctx = (states = {}) => ({ states: ref(states), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() })
const mk = (props, c = ctx()) => ({ w: mount(DevicesStrip, { props, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: c } } }), c })

describe('DevicesStrip 세로 카드', () => {
  it('확인 중 버튼은 연결 버튼과 같은 크기 클래스(BTN)를 쓴다', () => {
    const a = mk({ devices: [dev(1)] }).w.get('[data-testid="pair-invite-button"]').classes()
    const b = mk({ devices: [dev(1)] }, ctx({ s1: { state: 'pending', sessionId: 'z', expiresAt: Date.now() + 5000 } })).w.get('[data-testid="card-cancel"]').classes()
    for (const c of ['min-h-[28px]', 'w-full']) { expect(a).toContain(c); expect(b).toContain(c) }
  })
  it('다른 기기마다 카드(아바타·이름·기기 라벨·연결 버튼)가 있고 연결을 누르면 pair.invite(device)', async () => {
    const d1 = dev(1)
    const { w, c } = mk({ devices: [d1, dev(2)] })
    const cards = w.findAll('[data-testid="device-chip"]')
    expect(cards).toHaveLength(2)
    expect(cards[0].find('[data-testid="animal-avatar"]').exists()).toBe(true)
    expect(cards[0].get('[data-testid="chip-sub"]').text()).toMatch(/Mac/)
    await cards[0].get('[data-testid="pair-invite-button"]').trigger('click')
    expect(c.invite).toHaveBeenCalledWith(d1)
  })
  it('이미 1:1 방이 있으면 열기 버튼이 pair.open(roomId), 확인 중이면 취소 버튼', async () => {
    const { w, c } = mk({ devices: [dev(1), dev(2)] }, ctx({ s1: { state: 'paired', roomId: 'r1' }, s2: { state: 'pending', sessionId: 'x1', expiresAt: Date.now() + 9000 } }))
    await w.get('[data-testid="pair-open-button"]').trigger('click')
    expect(c.open).toHaveBeenCalledWith('r1')
    const cancel = w.get('[data-testid="card-cancel"]')
    expect(cancel.text()).toMatch(/^취소\s*\(\d+초\)$/)
    expect(cancel.attributes('aria-label')).toMatch(/연결 요청 취소, \d+초 남음/)
    expect(w.find('[data-testid="pair-pending-text"]').exists()).toBe(false)
    await cancel.trigger('click')
    expect(c.cancel).toHaveBeenCalledWith('x1')
  })
  it('비공개 방(pairable=false)에서는 연결 버튼을 숨긴다', () => {
    const { w } = mk({ devices: [dev(1)], pairable: false })
    expect(w.find('[data-testid="pair-invite-button"]').exists()).toBe(false)
  })
  it('기기 연결 카드는 항상 마지막이고, 혼자면 그것만 있다', async () => {
    const { w } = mk({ devices: [dev(1), dev(2)] })
    const kids = [...w.get('[data-testid="devices-chips"]').element.children]
    expect(kids[kids.length - 1].getAttribute('data-testid')).toBe('devices-connect')
    const alone = mk({ devices: [] }).w
    expect(alone.findAll('[data-testid="device-chip"]')).toHaveLength(0)
    expect(alone.get('[data-testid="devices-connect"]').text()).toContain('기기 연결')
    expect(alone.text()).not.toContain('연결된 다른 기기가 없어요')
    await alone.get('[data-testid="devices-connect"]').trigger('click')
    expect(alone.emitted('connect')).toHaveLength(1)
  })
  it('MobileShell: 방 바에는 아바타가 없고 기기 연결은 invite-qr', async () => {
    const w = mount(MobileShell, { props: { others: [dev(1)] }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="room-bar"] [data-testid="room-avatars"]').exists()).toBe(false)
    await w.get('[data-testid="devices-connect"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(1)
  })
})
