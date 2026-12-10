import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import DevicesStrip from './DevicesStrip.vue'
import MobileShell from './MobileShell.vue'

const dev = (n, extra = {}) => ({ socketId: `s${n}`, identity: { adj: 0, animal: n, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome', ...extra })
const g = { plugins: [i18n] }

describe('DevicesStrip', () => {
  it('다른 기기마다 칩 하나(아바타·이름·기기 라벨)', () => {
    const w = mount(DevicesStrip, { props: { devices: [dev(1), dev(2)] }, global: g })
    const chips = w.findAll('[data-testid="device-chip"]')
    expect(chips).toHaveLength(2)
    expect(chips[0].find('[data-testid="animal-avatar"]').exists()).toBe(true)
    expect(chips[0].text()).toMatch(/Mac/)
    expect(w.find('[data-testid="devices-alone"]').exists()).toBe(false)
  })
  it('혼자면 안내 문구와 기기 연결 버튼, 누르면 connect', async () => {
    const w = mount(DevicesStrip, { props: { devices: [] }, global: g })
    expect(w.find('[data-testid="device-chip"]').exists()).toBe(false)
    expect(w.get('[data-testid="devices-alone"]').text()).toContain('연결된 다른 기기가 없어요')
    await w.get('[data-testid="devices-connect"]').trigger('click')
    expect(w.emitted('connect')).toHaveLength(1)
  })
  it('MobileShell: 방 바에는 아바타가 없고 아래 줄에 others만, 기기 연결은 invite-qr', async () => {
    const w = mount(MobileShell, { props: { others: [dev(1)] }, global: g })
    expect(w.find('[data-testid="room-bar"] [data-testid="room-avatars"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="device-chip"]')).toHaveLength(1)
    await w.setProps({ others: [] })
    await w.get('[data-testid="devices-connect"]').trigger('click')
    expect(w.emitted('invite-qr')).toHaveLength(1)
  })
})
