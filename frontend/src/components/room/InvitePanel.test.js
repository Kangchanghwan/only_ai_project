import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import InvitePanel from './InvitePanel.vue'
import { mountRoomView } from '../../test/mountRoomView'
import { useAppStore } from '../../stores/app'
import i18n from '../../i18n/index.js'

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (u) => 'data:image/png;base64,' + btoa(u)) } }))
const G = 'prv-g-' + 'ab12'.repeat(6)
const P = 'prv-' + 'cd34'.repeat(6)
const me = { socketId: 'me', identity: { adj: 0, animal: 0 } }
const other = { socketId: 'o', identity: { adj: 1, animal: 1 } }
const PanelStub = { name: 'InvitePanel', template: '<div data-testid="invite-panel" />', props: ['roomId', 'group', 'legacyUrl', 'accent', 'hint', 'note'] }
const stubs = { AppHeader: true, AppFooter: true, LandingContent: true, TransferProgress: true, InvitePanel: PanelStub,
  FileGallery: { name: 'FileGallery', template: '<div class="gallery"><slot name="composer" /><div data-testid="composer-mark" /></div>', props: ['files'] } }
const base = { files: [], texts: [], mySocketId: 'me', myIdentity: me.identity, pairEnabled: true, ipRoomDevices: [], globalRoomDevices: [] }
const mountG = (over = {}, rooms = [{ roomId: G, name: '우리 방', peer: null, status: 'online' }], id = G) =>
  mountRoomView(RoomScreen, { props: { ...base, roomId: id, scope: 'prv:' + id, privateRooms: rooms, privateDevices: { [id]: [me] }, ...over }, global: { plugins: [i18n], stubs } })

let wide = true
beforeEach(() => { wide = true; window.matchMedia = (q) => ({ matches: q.includes('min-width') ? wide : (q.includes('max-width') ? !wide : false), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) })
afterEach(() => { vi.restoreAllMocks() })

describe('PC 빈 방 초대 패널 표시 조건', () => {
  it('그룹 방: 나뿐이고 목록이 비면 보인다', () => {
    expect(mountG().find('[data-testid="invite-panel"]').exists()).toBe(true)
  })
  it('다른 기기가 들어오면 사라진다', () => {
    expect(mountG({ privateDevices: { [G]: [me, other] } }).find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
  it('항목이 있으면(파일 또는 텍스트) 없다', () => {
    expect(mountG({ texts: [{ id: 't', content: 'a', timestamp: 1 }] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
    expect(mountG({ files: [{ name: 'a.pdf', size: 1, roomId: G, created: 1 }] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
  it('모바일 폭(<640px)이면 없다', () => {
    wide = false
    expect(mountG().find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
  it('1:1(예전 방): 상대가 오프라인이면 보이고, 접속 중이면 없다', () => {
    const rooms = (status) => [{ roomId: P, name: '', peer: null, status }]
    expect(mountG({}, rooms('offline'), P).find('[data-testid="invite-panel"]').exists()).toBe(true)
    expect(mountG({}, rooms('online'), P).find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
})

describe('초대 패널은 입력 상자(composer) 바로 위, 간격 mt-4 mb-4', () => {
  it('패널이 composer 슬롯 안 맨 앞에 있고 여백 클래스가 있다', () => {
    const w = mountG()
    const panel = w.get('[data-testid="invite-panel"]')
    expect(panel.classes()).toEqual(expect.arrayContaining(['mt-4', 'mb-4']))
    expect(panel.element.closest('.gallery')).not.toBeNull()
    const html = w.html()
    expect(html.indexOf('data-testid="invite-panel"')).toBeLessThan(html.indexOf('data-testid="composer-mark"'))
  })
})

describe('InvitePanel 같은 네트워크 모양', () => {
  it('ip 모양은 코랄 테두리·글자이고 QR 주소가 바뀌면(회차 갱신) 다시 그린다', async () => {
    useAppStore().ctx = { groupRooms: { copyUrl: vi.fn() } }
    const w = mount(InvitePanel, { props: { roomId: 'ip', legacyUrl: 'https://a.example/?qr=1', accent: 'ip', hint: '폰 카메라', note: '메모' }, global: { plugins: [i18n] } })
    await flushPromises()
    expect(w.get('[data-testid="invite-panel"]').classes()).toEqual(expect.arrayContaining(['border-ink', 'bg-surface']))
    expect(w.get('[data-testid="invite-panel"]').classes()).not.toContain('bg-primary/10')
    expect(w.get('[data-testid="invite-panel-copy"]').classes()).toContain('text-primary')
    expect(w.get('[data-testid="invite-panel-hint"]').text()).toBe('폰 카메라')
    await vi.waitFor(() => expect(w.find('[data-testid="invite-panel-qr"]').exists()).toBe(true))
    const first = w.get('[data-testid="invite-panel-qr"]').attributes('src')
    await w.setProps({ legacyUrl: 'https://a.example/?qr=2' })
    await vi.waitFor(() => expect(w.get('[data-testid="invite-panel-qr"]').attributes('src')).not.toBe(first))
  })
})

describe('InvitePanel', () => {
  const mkPanel = (props, groupRooms) => {
    useAppStore().ctx = { groupRooms }
    return mount(InvitePanel, { props, global: { plugins: [i18n] } })
  }
  it('그룹: 기존 초대 발급(issueInvite)으로 QR을 만들고 [링크 복사]는 같은 복사 함수를 쓴다', async () => {
    const issueInvite = vi.fn().mockResolvedValue({ url: 'https://x/#invite', qrDataUrl: 'data:image/png;base64,AA' })
    const copyUrl = vi.fn()
    const w = mkPanel({ roomId: G, group: true }, { issueInvite, copyUrl })
    expect(w.find('[data-testid="invite-panel-loading"]').exists()).toBe(true)
    await flushPromises()
    expect(issueInvite).toHaveBeenCalledWith(G)
    expect(w.get('[data-testid="invite-panel-title"]').text()).toBe('다른 기기를 불러오세요')
    expect(w.get('[data-testid="invite-panel-hint"]').text()).toBe('휴대폰 카메라로 찍으면 바로 들어와요')
    expect(w.get('[data-testid="invite-panel-qr"]').attributes('src')).toContain('data:image')
    await w.get('[data-testid="invite-panel-copy"]').trigger('click')
    expect(copyUrl).toHaveBeenCalledWith('https://x/#invite')
    expect(w.get('[data-testid="invite-panel-copy"]').classes()).toEqual(expect.arrayContaining(['bg-surface', 'border-scope-private', 'text-scope-private']))
  })
  it('발급이 실패하면 오류 문구를 보이고 복사는 꺼진다', async () => {
    const w = mkPanel({ roomId: G, group: true }, { issueInvite: vi.fn().mockRejectedValue(new Error('x')), copyUrl: vi.fn() })
    await flushPromises()
    expect(w.find('[data-testid="invite-panel-failed"]').exists()).toBe(true)
    expect(w.get('[data-testid="invite-panel-copy"]').attributes('disabled')).toBeDefined()
  })
})

describe('같은 네트워크·전체 공유 (PC)', () => {
  const mountS = (scope, over = {}) => mountRoomView(RoomScreen, { props: { ...base, roomId: 'ip-room', scope, privateRooms: [], qrUrl: 'https://www.clipboardapp.org/?qr=abc', ...over }, global: { plugins: [i18n], stubs } })
  it('A: 같은 네트워크에 나뿐이고 목록이 비면 입력 상자 위 패널(코랄), 같은 qrUrl을 쓴다', () => {
    const w = mountS('ip', { ipRoomDevices: [me] })
    const panel = w.getComponent(PanelStub)
    expect(panel.props('accent')).toBe('ip')
    expect(panel.props('legacyUrl')).toBe('https://www.clipboardapp.org/?qr=abc')
    expect(panel.props('hint')).toBe('폰 카메라로 찍으면 바로 연결돼요')
    expect(panel.props('note')).toBe('다른 네트워크의 휴대폰이면 연결 요청이 와요')
    const html = w.html()
    expect(html.indexOf('data-testid="invite-panel"')).toBeLessThan(html.indexOf('data-testid="composer-mark"'))
  })
  it('A: 다른 기기가 있거나 항목이 있거나 모바일 폭이면 패널이 없다', () => {
    expect(mountS('ip', { ipRoomDevices: [me, other] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
    expect(mountS('ip', { ipRoomDevices: [me], texts: [{ id: 't', content: 'a', timestamp: 1 }] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
    wide = false
    expect(mountS('ip', { ipRoomDevices: [me] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
  it('전체 공유에는 A 패널이 없다', () => {
    expect(mountS('global', { ipRoomDevices: [me] }).find('[data-testid="invite-panel"]').exists()).toBe(false)
  })
  it('B: 같은 네트워크는 "+ 초대"(코랄 테두리), 전체 공유는 "휴대폰에서 열기"(sage 테두리), 기기 유무와 상관없이 보이고 누르면 시트가 열린다', async () => {
    const ip = mountS('ip', { ipRoomDevices: [me, other] })
    const b = ip.get('[data-testid="scope-open-phone"]')
    expect(b.text()).toBe('+ 초대')
    expect(b.classes()).toEqual(expect.arrayContaining(['bg-surface', 'border', 'border-primary', 'text-primary']))
    await b.trigger('click')
    const gl = mountS('global')
    const g = gl.get('[data-testid="scope-open-phone"]')
    expect(g.text()).toBe(i18n.global.t('globalQr.open'))
    expect(g.classes()).toEqual(expect.arrayContaining(['border-scope-global', 'text-scope-global']))
  })
  it('B: 방(비공개) 화면에는 이 버튼이 없다', () => {
    const w = mountG()
    expect(w.find('[data-testid="scope-open-phone"]').exists()).toBe(false)
  })
})

describe('InvitePanel 정적 import 없음 (초기 번들)', () => {
  it('qrcode 를 직접 정적으로 불러오지 않고 lazyQrcode 를 쓴다', async () => {
    const src = (await import('./InvitePanel.vue?raw')).default
    expect(src).not.toMatch(/from 'qrcode'/)
    expect(src).toMatch(/lazyQrcode/)
  })
})
