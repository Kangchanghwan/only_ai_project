import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import RoomsTab from './RoomsTab.vue'
import QrScanner from './QrScanner.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })

describe('QR로 참여: 앱 안 스캐너', () => {
  it('방 탭에는 QR로 참여 버튼이 없다', () => {
    const w = mount(RoomsTab, { global: { plugins: [i18n] } })
    expect(w.find('[data-testid=rooms-qr]').exists()).toBe(false)
  })
  it('닫기를 누르면 close를 보낸다', async () => {
    const w = mount(QrScanner, { global: { plugins: [i18n] } })
    await w.get('[data-testid=qr-scanner-close]').trigger('click')
    expect(w.emitted('close')).toBeTruthy()
  })
})
