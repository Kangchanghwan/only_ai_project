import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import WakeQrPanel from './WakeQrPanel.vue'
describe('WakeQrPanel hideLinesOnMobile', () => {
  it('켜면 안내 두 줄에 max-sm:hidden, 끄면 없음', () => {
    const on = mount(WakeQrPanel, { props: { qrUrl: '', line1: 'a', line2: 'b', hideLinesOnMobile: true } })
    expect(on.get('[data-testid="wake-qr-line1"]').classes()).toContain('max-sm:hidden')
    expect(on.get('[data-testid="wake-qr-line2"]').classes()).toContain('max-sm:hidden')
    const off = mount(WakeQrPanel, { props: { qrUrl: '', line1: 'a', line2: 'b' } })
    expect(off.get('[data-testid="wake-qr-line1"]').classes()).not.toContain('max-sm:hidden')
  })
})
