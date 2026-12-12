import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import FileGallery from '../items/FileGallery.vue'
import i18n from '../../i18n/index.js'

const stubs = { AppHeader: { template: '<div><slot /></div>' }, TextShareBox: true, AppFooter: true, LandingContent: true, FileGallery: true }
const me = { socketId: 'me', identity: { adj: 1, animal: 1, suffix: 0 } }
const o1 = { socketId: 'o1', identity: { adj: 2, animal: 2, suffix: 0 } }
const far = { socketId: 'f1', identity: { adj: 3, animal: 3, suffix: 0 } }
const base = { roomId: 'r', files: [], texts: [], scope: 'ip', mySocketId: 'me', myIdentity: me.identity, ipRoomDevices: [me, o1], globalRoomDevices: [me, o1, far], pairEnabled: true, rerollAvailableAt: 0 }
const mk = (props = {}) => mountRoomView(RoomScreen, { props: { ...base, ...props }, global: { plugins: [i18n], stubs }, attachTo: document.body })
afterEach(() => { document.body.innerHTML = '' })

describe('데스크톱: 기기 모달에 복원된 기능', () => {
  it('내 줄에 다시 뽑기(이유 문구 포함)가 있고 누르면 reroll-identity', async () => {
    const w = mk()
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(document.querySelector('[data-testid="reroll-hint"]').textContent.length).toBeGreaterThan(0)
    document.querySelector('[data-testid="settings-reroll"]').click()
    expect(w.emitted('reroll-identity')).toHaveLength(1)
  })
  it('쿨다운 중이면 다시 뽑기가 비활성이고 대기 문구가 나온다', async () => {
    const w = mk({ rerollAvailableAt: Date.now() + 60000 })
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(document.querySelector('[data-testid="settings-reroll"]').disabled).toBe(true)
  })
  it('같은 네트워크에서만 "다른 네트워크 기기" 줄과 보기 토글', async () => {
    const w = mk()
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(document.querySelector('[data-testid="other-network-title"]').textContent).toContain('1대')
    expect(document.querySelector('[data-testid="other-network-list"]').getAttribute('data-mode')).toBe('pair')
    expect(document.querySelectorAll('[data-testid="other-network-item"]')).toHaveLength(0) // 기본 접힘
    document.querySelector('[data-testid="other-network-toggle"]').click(); await nextTick()
    expect(document.querySelectorAll('[data-testid="other-network-item"]')).toHaveLength(1)
    w.unmount()
    const g = mk({ scope: 'global' })
    await g.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(document.querySelector('[data-testid="other-network-list"]')).toBeNull()
  })
})

describe('데스크톱: 방 메뉴와 설명', () => {
  it('탭 줄 새 방 버튼 → group-add, 옛 + 방 추가 입구는 없다', async () => {
    const w = mk()
    await w.get('[data-testid="group-create"]').trigger('click')
    expect(w.emitted('group-add')).toHaveLength(1)
    expect(w.find('[data-testid="room-add-menu"]').exists()).toBe(false) // 옛 "+ 방 추가" 입구는 PC 에서 없다
    expect(w.find('[data-testid="room-add-button"]').exists()).toBe(false)
  })
  it('pairEnabled가 아니면 새 방 버튼이 없다', () => {
    expect(mk({ pairEnabled: false }).find('[data-testid="group-create"]').exists()).toBe(false)
  })
  it('누가 볼 수 있는지 한 줄 설명', () => {
    const ip = mk()
    expect(ip.find('[data-testid="room-who-line"]').exists()).toBe(false) // 한 줄 설명은 안내 상자로 바뀌었다
    expect(ip.get('[data-testid="ip-notice-box"]').text()).toMatch(/와이파이/)
    const gl = mk({ scope: 'global' })
    expect(gl.find('[data-testid="room-who-line"]').exists()).toBe(false)
    expect(gl.get('[data-testid="global-warning"]').text()).toMatch(/모두|누구나|공개|볼 수 있/)
  })
})

describe('Shift+클릭 범위 선택', () => {
  const files = [1, 2, 3, 4].map((n) => ({ name: `f${n}.pdf`, size: 1, type: 'application/pdf', roomId: 'r', created: 100 - n, url: 'http://x/' + n }))
  it('앵커부터 Shift+클릭한 파일까지 선택', async () => {
    const w = mount(FileGallery, { props: { files, roomId: 'r', mobile: true }, global: { plugins: [i18n] }, attachTo: document.body })
    const rows = () => w.findAll('.file-row')
    await rows()[0].trigger('click') // 행 탭 = 선택 모드 진입 + 선택
    await rows()[2].trigger('click', { shiftKey: true })
    expect(w.findAll('[data-selected="true"]')).toHaveLength(3)
    w.unmount()
  })
})

describe('PC 안내 상자 · 탭 줄 고정', () => {
  it('같은 네트워크 상자: 바 선 색 1px 테두리·bg-surface·"+ 초대"(흰 바탕 코랄 테두리), 전체 공유 상자는 flex + "휴대폰에서 열기"(sage 테두리)', () => {
    const ip = mk().get('[data-testid="ip-notice-box"]')
    expect(ip.classes()).toEqual(expect.arrayContaining(['flex', 'items-center', 'gap-3', 'border', 'border-[var(--color-bar-line)]', 'bg-surface', 'rounded-none', 'p-3', 'text-sm', 'mb-4']))
    const b = ip.get('[data-testid="scope-open-phone"]')
    expect(b.text()).toBe('+ 초대')
    expect(b.classes()).toEqual(expect.arrayContaining(['bg-surface', 'border', 'border-primary', 'text-primary', 'min-h-[44px]', 'rounded-none']))
    const g = mk({ scope: 'global' }).get('[data-testid="global-warning"]')
    expect(g.classes()).toEqual(expect.arrayContaining(['flex', 'items-center', 'gap-3']))
    const gb = g.get('[data-testid="scope-open-phone"]')
    expect(gb.text()).toBe('휴대폰에서 열기')
    expect(gb.classes()).toEqual(expect.arrayContaining(['bg-surface', 'border-scope-global', 'text-scope-global', 'min-h-[44px]']))
  })
  it('방 탭 줄은 PC에서 sticky(top-0, 시트·메뉴보다 아래 z-20)이고 배경용 클래스를 갖는다', () => {
    const row = mk().get('[data-testid="room-row"]')
    expect(row.classes()).toEqual(expect.arrayContaining(['sm:sticky', 'sm:top-0', 'sm:z-20', 'room-row-sticky']))
  })
})
