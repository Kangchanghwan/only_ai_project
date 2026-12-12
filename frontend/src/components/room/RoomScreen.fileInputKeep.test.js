import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'

// 모바일 빈 방에서 파일 선택창을 열었다 돌아오면(visibilitychange → 목록 재조회 → isLoading true) 입력 카드가 다시 그려져
// file input 이 DOM 에서 사라지고 change 가 오지 않던 문제
const stubs = {
  AppHeader: { template: '<div><slot /></div>' }, ShareScopeTabs: { template: '<div></div>' },
  AppFooter: { template: '<div></div>' }, LandingContent: { template: '<div></div>' }, ConnectionCard: { template: '<div></div>' },
  FileGallery: { template: '<div><slot name="composer" /></div>' },
  TextShareBox: { name: 'TextShareBox', template: '<div><input type="file" data-testid="file-input" /></div>' }
}
const base = { roomId: 'room-shared', files: [], texts: [], isLoading: false, userCount: 1, isConnecting: false, scope: 'ip', ipRoomDevices: [], globalRoomDevices: [] }
const orig = window.matchMedia

describe('모바일 빈 방: 복귀 재조회 중에도 file input 이 유지된다', () => {
  beforeEach(() => { window.matchMedia = vi.fn((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) })
  afterEach(() => { window.matchMedia = orig })

  it('isLoading 이 true 로 바뀌어도 같은 input 요소가 남는다', async () => {
    const w = mountRoomView(RoomScreen, { props: base, attachTo: document.body, global: { plugins: [i18n], stubs } })
    await nextTick()
    const el = w.find('[data-testid="file-input"]')
    expect(el.exists()).toBe(true)
    const dom = el.element
    await w.setProps({ isLoading: true })
    await nextTick()
    expect(dom.isConnected).toBe(true)
    expect(w.find('[data-testid="file-input"]').element).toBe(dom)
    await w.setProps({ isLoading: false })
    await nextTick()
    expect(w.find('[data-testid="file-input"]').element).toBe(dom)
    w.unmount()
  })
})
