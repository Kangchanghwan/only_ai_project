import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { nextTick } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'
import { saveListHint, resetLayoutHintCache } from '../../utils/layoutHint'

const stubs = {
  AppHeader: { template: '<div><slot /></div>' }, ShareScopeTabs: { template: '<div></div>' }, AppFooter: { template: '<div></div>' },
  LandingContent: { template: '<div></div>' }, ConnectionCard: { template: '<div></div>' }, FileGallery: true
}
const base = { roomId: 'room-shared', files: [], texts: [], isLoading: false, userCount: 1, isConnecting: false, scope: 'ip', ipRoomDevices: [], globalRoomDevices: [] }
const orig = window.matchMedia
const mk = (props = {}) => mountRoomView(RoomScreen, { props: { ...base, ...props }, attachTo: document.body, global: { plugins: [i18n], stubs } })
const shell = (w) => w.findComponent({ name: 'MobileShell' })

beforeEach(() => {
  localStorage.clear(); resetLayoutHintCache()
  window.matchMedia = vi.fn((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
})
afterEach(() => { window.matchMedia = orig })

describe('모바일: 지난번에 항목이 있던 범위는 첫 목록 전에도 항목 있는 배치', () => {
  it('기억 있음: 연결 전·로딩 중 모두 빈 방 배치·초대 카드 없이 입력줄이 아래에 있다', async () => {
    saveListHint('ip', { files: 0, texts: 1 })
    const w = mk()
    await nextTick()
    expect(shell(w).props('showEmpty')).toBe(false)
    expect(shell(w).props('emptyPending')).toBe(false)
    expect(document.querySelector('[data-testid="mobile-empty"]')).toBeNull()
    expect(document.querySelector('[data-testid="invite-card"]')).toBeNull()
    await w.setProps({ isLoading: true }); await nextTick()
    expect(shell(w).props('showEmpty')).toBe(false)
    expect(document.querySelector('[data-testid="mobile-empty"]')).toBeNull()
    w.unmount()
  })
  it('기억 있음인데 실제로 비어 있으면 로드 뒤에 빈 방 배치로 바뀐다', async () => {
    saveListHint('ip', { files: 1, texts: 0 })
    const w = mk({ isLoading: true })
    await nextTick()
    expect(shell(w).props('showEmpty')).toBe(false)
    await w.setProps({ isLoading: false }); await nextTick()
    expect(shell(w).props('showEmpty')).toBe(true)
    w.unmount()
  })
  it('기억 없음 또는 0개면 지금처럼 빈 방 배치', async () => {
    const a = mk(); await nextTick()
    expect(shell(a).props('showEmpty')).toBe(true)
    a.unmount()
    saveListHint('ip', { files: 0, texts: 0 })
    const b = mk(); await nextTick()
    expect(shell(b).props('showEmpty')).toBe(true)
    b.unmount()
  })
})
