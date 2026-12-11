import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key) => key })
}))

const canInstall = ref(false)
const isInstalled = ref(false)
const promptInstall = vi.fn()

vi.mock('../composables/ui/usePWAInstall.js', () => ({
  usePWAInstall: () => ({ canInstall, isInstalled, promptInstall })
}))

const pushSupported = ref(false)
const pushEnabled = ref(false)
const pushPermission = ref('default')
const pushEnable = vi.fn()
const pushDisable = vi.fn()
vi.mock('../composables/ui/usePush.js', () => ({
  usePush: () => ({ supported: pushSupported, enabled: pushEnabled, permission: pushPermission, enable: pushEnable, disable: pushDisable })
}))
const showSuccess = vi.fn()
const showError = vi.fn()
const showInfo = vi.fn()
vi.mock('../composables/ui/useNotification.js', () => ({
  useNotification: () => ({ showSuccess, showError, showInfo })
}))

import AppFooter from './AppFooter.vue'
import { FEEDBACK_FORM_URL } from '../constants/feedback.js'

describe('AppFooter.vue', () => {
  beforeEach(() => {
    canInstall.value = false
    isInstalled.value = false
    promptInstall.mockClear()
    pushSupported.value = false
    pushEnabled.value = false
    pushPermission.value = 'default'
    pushEnable.mockReset()
    pushDisable.mockReset()
    showSuccess.mockClear(); showError.mockClear(); showInfo.mockClear()
  })

  it('canInstall이 false면 설치 유도 행을 렌더링하지 않는다', () => {
    const wrapper = mount(AppFooter)
    expect(wrapper.find('[data-testid="pwa-install-row"]').exists()).toBe(false)
  })

  it('설치 유도 행은 푸터에 없다 (헤더 더 보기 메뉴로 이동)', () => {
    canInstall.value = true
    const wrapper = mount(AppFooter)
    expect(wrapper.find('[data-testid="pwa-install-row"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="pwa-install-button"]').exists()).toBe(false)
  })

  it('건의하기 링크를 상수 URL로 새 탭에서 열도록 렌더링한다', () => {
    const wrapper = mount(AppFooter)
    const link = wrapper.find('[data-testid="feedback-link"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe(FEEDBACK_FORM_URL)
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
    expect(link.text()).toBe('footer.feedback')
  })

  it('도착 알림 줄은 푸터에 없다 (헤더 더 보기 메뉴로 이동)', () => {
    pushSupported.value = true
    const wrapper = mount(AppFooter)
    expect(wrapper.find('[data-testid="push-row"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="push-enable"]').exists()).toBe(false)
  })
})
