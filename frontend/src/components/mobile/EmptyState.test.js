import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from '../RoomScreen.vue'
import i18n from '../../i18n/index.js'

const stubs = {
  AppFooter: true, LandingContent: { template: '<h2 data-testid="landing-content">PC와 스마트폰 사이</h2>' },
  TransferProgress: true, FileGallery: true
}
const base = { files: [], texts: [], scope: 'ip', mySocketId: 'me', myIdentity: { adj: 0, animal: 0 }, ipRoomDevices: [], globalRoomDevices: [] }
afterEach(() => vi.unstubAllGlobals())

describe('모바일 빈 피드', () => {
  it('빈 상태 안내·두 버튼을 보이고, 소개(landing)는 피드 밖 도움말 창 DOM에 남는다', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mount(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick()
    expect(document.querySelector('[data-testid="mobile-shell"]')).not.toBeNull()
    const empty = document.querySelector('[data-testid="mobile-empty"]')
    expect(empty).not.toBeNull()
    expect(empty.querySelector('[data-testid="empty-paste"]')).not.toBeNull()
    expect(empty.querySelector('[data-testid="empty-add-files"]')).not.toBeNull()
    const landing = document.querySelectorAll('[data-testid="landing-content"]')
    expect(landing).toHaveLength(1)
    expect(landing[0].textContent).toContain('PC와 스마트폰 사이')
    expect(landing[0].closest('[data-testid="mobile-feed"]')).toBeNull()
    expect(document.querySelector('[data-testid="mobile-feed"]').textContent).not.toContain('PC와 스마트폰 사이')
    // 붙여넣기 버튼은 기존 paste-content 이벤트를 올린다
    empty.querySelector('[data-testid="empty-paste"]').click()
    expect(w.emitted('paste-content')).toHaveLength(1)
    w.unmount()
  })
})
