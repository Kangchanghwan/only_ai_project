import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { enableAutoUnmount } from '@vue/test-utils'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'

const track = vi.hoisted(() => vi.fn())
vi.mock('../../utils/analytics', () => ({ trackEvent: track }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,AAAA') } }))

const me = { socketId: 'me', identity: { adj: 0, animal: 0 } }
const other = { socketId: 'o', identity: { adj: 1, animal: 1 } }
const PanelStub = { name: 'InvitePanel', template: '<div data-testid="invite-panel" />', props: ['roomId', 'group', 'legacyUrl', 'accent', 'hint', 'note'] }
const stubs = { AppHeader: true, AppFooter: true, LandingContent: true, TransferProgress: true, InvitePanel: PanelStub, TextShareBox: true,
  FileGallery: { name: 'FileGallery', template: '<div><slot name="composer" /></div>', props: ['files'] } }
const base = { roomId: 'ip-room', scope: 'ip', files: [], texts: [], mySocketId: 'me', myIdentity: me.identity, pairEnabled: true, privateRooms: [], globalRoomDevices: [] }
const mk = (over = {}) => mountRoomView(RoomScreen, { props: { ...base, ...over }, global: { plugins: [i18n], stubs } })
const views = () => track.mock.calls.filter((c) => c[0] === 'empty_state_view')

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers()
  track.mockReset()
  sessionStorage.clear()
  window.matchMedia = (q) => ({ matches: q.includes('min-width'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh)')
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('PC 같은 네트워크 빈 화면: empty_state_view', () => {
  it('나 혼자라 초대 패널이 3초 보이면 1회 (값은 예전 그대로)', async () => {
    const w = mk({ ipRoomDevices: [me] })
    expect(w.find('[data-testid="invite-panel"]').exists()).toBe(true)
    vi.advanceTimersByTime(3500)
    expect(views()).toEqual([['empty_state_view', { is_mobile: false, locale: 'ko' }]])
    await w.setProps({ texts: [{ id: 't', content: 'a', timestamp: 1 }] })
    await w.setProps({ texts: [] })
    vi.advanceTimersByTime(5000)
    expect(views()).toHaveLength(1)
  })
  it('다른 기기가 있으면 보내지 않는다', () => {
    mk({ ipRoomDevices: [me, other] })
    vi.advanceTimersByTime(5000)
    expect(views()).toHaveLength(0)
  })
  it('명단이 오기 전(나도 아직 없음)에는 세지 않는다', () => {
    mk({ ipRoomDevices: [] })
    vi.advanceTimersByTime(5000)
    expect(views()).toHaveLength(0)
  })
  it('혼자였다가 다른 기기가 들어오면 peer_joined, connected_any(ip_first)', async () => {
    const w = mk({ ipRoomDevices: [me] })
    vi.advanceTimersByTime(4000)
    await w.setProps({ ipRoomDevices: [me, other] })
    expect(track).toHaveBeenCalledWith('peer_joined', { wait_sec: 4, had_empty_state: true, is_mobile: false })
    expect(track).toHaveBeenCalledWith('connected_any', { way: 'ip_first' })
  })
})

describe('PC 빈 화면: 편집 시작 카드', () => {
  it('혼자일 때만 초대 패널 옆에 나온다', async () => {
    const w = mk({ ipRoomDevices: [me] })
    expect(w.find('[data-testid="edit-start-card"]').exists()).toBe(true)
    await w.setProps({ ipRoomDevices: [me, other] })
    expect(w.find('[data-testid="edit-start-card"]').exists()).toBe(false)
  })
  it('전체 공유에는 나오지 않는다', () => {
    expect(mk({ scope: 'global', ipRoomDevices: [me] }).find('[data-testid="edit-start-card"]').exists()).toBe(false)
  })
})

describe('혼자 먼저 보낸 뒤의 초대 안내', () => {
  const mine = { id: 't', content: 'a', timestamp: 1, sender: { identity: me.identity } }
  const panel = (w) => w.find('[data-testid="invite-panel"]').exists()
  it('내가 보낸 글이나 파일만 있으면 다른 기기가 들어올 때까지 남는다', async () => {
    const w = mk({ ipRoomDevices: [me], texts: [mine] })
    expect(panel(w)).toBe(true)
    expect(w.find('[data-testid="edit-start-card"]').exists()).toBe(false)
    await w.setProps({ ipRoomDevices: [me, other] })
    expect(panel(w)).toBe(false)
    expect(panel(mk({ ipRoomDevices: [me], files: [{ name: 'a.pdf', size: 1, roomId: 'ip-room', created: 1, uploader: { identity: me.identity } }] }))).toBe(true)
  })
  it('받은 것이 있거나 보낸 사람을 모르면 나오지 않는다', () => {
    expect(panel(mk({ ipRoomDevices: [me], texts: [mine, { ...mine, id: 'u', sender: { identity: other.identity } }] }))).toBe(false)
    expect(panel(mk({ ipRoomDevices: [me], texts: [{ id: 't', content: 'a', timestamp: 1 }] }))).toBe(false)
  })
  it('빈 화면 측정에는 넣지 않는다', () => {
    mk({ ipRoomDevices: [me], texts: [mine] })
    vi.advanceTimersByTime(5000)
    expect(views()).toHaveLength(0)
  })
  it('PC 첫 화면은 입력 칸이 초대 안내보다 먼저다', () => {
    const html = mk({ ipRoomDevices: [me] }).html()
    expect(html.indexOf('text-share-box')).toBeGreaterThan(-1)
    expect(html.indexOf('text-share-box')).toBeLessThan(html.indexOf('invite-panel'))
  })
})
