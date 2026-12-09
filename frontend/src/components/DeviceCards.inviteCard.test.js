import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import DeviceCards from './DeviceCards.vue'
import i18n from '../i18n/index.js'

const dev = (socketId, i) => ({ socketId, identity: { adj: i + 2, animal: i + 2 }, deviceType: 'desktop', browser: 'Chrome', os: 'macOS', joinedAt: 1000 - i })
const devices = [dev('me', -2), dev('a', 1), dev('b', 2)]
const mk = (props = {}) => mount(DeviceCards, { props: { devices, mySocketId: 'me', myIdentity: { adj: 0, animal: 0 }, scope: 'ip', ...props }, global: { plugins: [i18n] } })

describe('DeviceCards 휴대폰 초대 카드는 기기 줄에 끼지 않는다', () => {
  it('카드 줄에는 기기 카드만 있다 (점선 초대 타일 없음)', () => {
    i18n.global.locale.value = 'ko'
    const w = mk()
    expect(w.find('[data-testid="invite-phone-card"]').exists()).toBe(false)
    expect(Array.from(w.find('[data-testid="device-cards-strip"]').element.children)).toHaveLength(3)
    expect(w.findAll('[data-testid="device-card"]')).toHaveLength(3)
  })
  it('PC 2줄 용량: 5칸이면 카드 9장 + "+N" 타일 (초대 타일이 칸을 쓰지 않는다)', async () => {
    i18n.global.locale.value = 'ko'
    let roCb
    globalThis.ResizeObserver = class { constructor(cb) { roCb = cb } observe() {} disconnect() {} }
    const many = [dev('me', -2), ...Array.from({ length: 11 }, (_, i) => dev(`d${i}`, i))]
    const w = mk({ devices: many })
    Object.defineProperty(w.find('[data-testid="device-cards-strip"]').element, 'clientWidth', { value: 774, configurable: true })
    roCb([])
    await w.vm.$nextTick()
    expect(w.findAll('[data-testid="device-card"]')).toHaveLength(9)
    expect(w.find('[data-testid="cards-more-tile"]').exists()).toBe(true)
  })
  afterEach(() => { delete globalThis.ResizeObserver })
})
