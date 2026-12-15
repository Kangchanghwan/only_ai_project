import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from '../room/RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import TextShareBox from '../items/TextShareBox.vue'
import Composer from './Composer.vue'
import i18n from '../../i18n/index.js'
import '../sheets/HelpModal.vue' // 지연 불러오기(defineAsyncComponent)가 테스트에서 바로 풀리도록 미리 불러 둔다
// 이 테스트는 소개·FAQ가 도움말 창 DOM에 있는지(검색 로봇 기준)를 본다: 로봇처럼 바로 마운트한다
vi.mock('../../utils/helpMount', () => ({ shouldMountHelpEagerly: () => true }))

const stubs = { AppFooter: true, LandingContent: { template: '<div />' }, TransferProgress: true, FileGallery: true }
const base = { files: [], texts: [], scope: 'ip', mySocketId: 'me', myIdentity: { adj: 0, animal: 0 }, ipRoomDevices: [], globalRoomDevices: [] }
afterEach(() => vi.unstubAllGlobals())

describe('모바일 빈 화면 입력 카드', () => {
  const setup = async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    return w
  }
  it('요약 줄이 사용법 열기 버튼(≥44px, "· 사용법 보기 + 화살표")이고 누르면 도움말이 열린다', async () => {
    const w = await setup()
    const btn = document.querySelector('[data-testid="mobile-empty"] button[data-testid="text-storage"]')
    expect(btn).not.toBeNull()
    expect(btn.className).toContain('min-h-[44px]')
    expect(btn.textContent).toContain('사용법 보기')
    expect(btn.textContent).not.toContain('›')
    expect(btn.querySelector('[data-testid="icon-chevron"]').getAttribute('data-dir')).toBe('right')
    expect(btn.textContent).toContain('파일당')
    btn.click(); await nextTick()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull())
    w.unmount()
  })
  it('데스크톱 키보드 안내(Ctrl+V / Ctrl+Enter)가 없다', async () => {
    const w = await setup()
    const empty = document.querySelector('[data-testid="mobile-empty"]')
    expect(empty.textContent).not.toMatch(/Ctrl|Cmd|⌘/)
    expect(empty.innerHTML).not.toMatch(/Ctrl|Cmd/)
    w.unmount()
  })
})

describe('숨은 파일 입력은 보조기술에서 숨긴다(데스크톱 포함)', () => {
  it('TextShareBox · Composer의 file input에 aria-hidden', () => {
    const t = mount(TextShareBox, { global: { plugins: [i18n] } })
    expect(t.get('[data-testid="file-input"]').attributes('aria-hidden')).toBe('true')
    const c = mount(Composer, { global: { plugins: [i18n] } })
    expect(c.get('[data-testid="file-input"]').attributes('aria-hidden')).toBe('true')
    expect(c.get('[data-testid="photo-input"]').attributes('aria-hidden')).toBe('true')
  })
  it('데스크톱 기본 TextShareBox는 단축키 안내와 일반 div 요약 줄을 그대로 둔다', () => {
    const t = mount(TextShareBox, { global: { plugins: [i18n] } })
    expect(t.find('[data-testid="text-autoshare-hint"]').exists()).toBe(true)
    expect(t.get('[data-testid="text-storage"]').element.tagName).toBe('DIV')
  })
})
