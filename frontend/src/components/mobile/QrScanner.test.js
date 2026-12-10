import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import RoomsTab from './RoomsTab.vue'
import QrScanner from './QrScanner.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })

describe('QR로 참여: 앱 안 스캐너', () => {
  it('버튼을 눌러야 스캐너가 열리고(카메라는 그때만), 지원 안 하면 기본 카메라 앱 안내를 보인다', async () => {
    delete window.BarcodeDetector
    const w = mount(RoomsTab, { global: { plugins: [i18n] } })
    expect(w.find('[data-testid=qr-scanner]').exists()).toBe(false)
    await w.get('[data-testid=rooms-qr]').trigger('click')
    expect(w.find('[data-testid=qr-scanner]').exists()).toBe(true)
    await new Promise((r) => setTimeout(r, 0))
    expect(w.get('[data-testid=qr-scanner-problem]').text()).toContain('기본 카메라 앱')
  })
  it('닫기를 누르면 close를 보낸다', async () => {
    const w = mount(QrScanner, { global: { plugins: [i18n] } })
    await w.get('[data-testid=qr-scanner-close]').trigger('click')
    expect(w.emitted('close')).toBeTruthy()
  })
})
