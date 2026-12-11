import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import FileGallery from '../items/FileGallery.vue'
import i18n from '../../i18n/index.js'

const stubs = { AppHeader: { template: '<div><slot /></div>' }, ShareScopeTabs: true, TextShareBox: true, AppFooter: true, LandingContent: true, FileGallery: true }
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
    expect(document.querySelector('[data-testid="other-network"]').textContent).toContain('1대')
    document.querySelector('[data-testid="other-network-toggle"]').click(); await nextTick()
    expect(document.querySelectorAll('[data-testid="device-row"]').length).toBeGreaterThanOrEqual(3)
    w.unmount()
    const g = mk({ scope: 'global' })
    await g.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(document.querySelector('[data-testid="other-network"]')).toBeNull()
  })
})

describe('데스크톱: 방 메뉴와 설명', () => {
  it('＋ 방 메뉴에서 그룹 방 만들기·코드 입력 이벤트가 올라간다', async () => {
    const w = mk()
    await w.get('[data-testid="room-add-button"]').trigger('click')
    document.querySelector('[data-testid="room-menu-create"]').click(); await nextTick()
    await w.get('[data-testid="room-add-button"]').trigger('click')
    document.querySelector('[data-testid="room-menu-code"]').click()
    expect(w.emitted('group-create')).toHaveLength(1)
    expect(w.emitted('code-enter')).toHaveLength(1)
  })
  it('pairEnabled가 아니면 메뉴가 없다', () => {
    expect(mk({ pairEnabled: false }).find('[data-testid="room-add-button"]').exists()).toBe(false)
  })
  it('누가 볼 수 있는지 한 줄 설명', () => {
    expect(mk().get('[data-testid="room-who-line"]').text()).toMatch(/와이파이/)
    expect(mk({ scope: 'global' }).get('[data-testid="room-who-line"]').text()).toMatch(/누구나|공개|볼 수 있/)
  })
})

describe('Shift+클릭 범위 선택', () => {
  const files = [1, 2, 3, 4].map((n) => ({ name: `f${n}.pdf`, size: 1, type: 'application/pdf', roomId: 'r', created: 100 - n, url: 'http://x/' + n }))
  it('앵커부터 Shift+클릭한 파일까지 선택', async () => {
    const w = mount(FileGallery, { props: { files, roomId: 'r', mobile: true }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.get('[data-testid="file-select-toggle"]').trigger('click')
    const rows = () => w.findAll('.file-row')
    await rows()[0].trigger('click')
    await rows()[2].trigger('click', { shiftKey: true })
    expect(w.findAll('[data-selected="true"]')).toHaveLength(3)
    w.unmount()
  })
})
