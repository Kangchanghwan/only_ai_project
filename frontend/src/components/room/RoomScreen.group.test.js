import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'

const stubs = {
  AppHeader: true, AppFooter: true, LandingContent: true, TransferProgress: true,
  FileGallery: { name: 'FileGallery', template: '<div class="gallery"><slot name="send" /><slot name="composer" /></div>', props: ['files'] },
  ConnectionCard: { name: 'ConnectionCard', template: '<div><button data-testid="cc-create" @click="$emit(\'group-create\')" /><button data-testid="cc-code" @click="$emit(\'code-enter\')" /></div>', props: ['otherNetworkDevices', 'devices'], emits: ['group-create', 'code-enter'] }
}
const G = 'prv-g-' + 'ab12'.repeat(6)
const me = { socketId: 'me', identity: { adj: 0, animal: 0 } }
const other = { socketId: 'o', identity: { adj: 1, animal: 1 } }
const base = {
  roomId: G, files: [], texts: [], scope: 'prv:' + G, mySocketId: 'me', myIdentity: me.identity,
  pairEnabled: true, ipRoomDevices: [], globalRoomDevices: []
}
const room = (status = 'online') => [{ roomId: G, name: '우리 방', peer: null, status }]
const mountWith = (props) => mountRoomView(RoomScreen, { props: { ...base, ...props }, global: { plugins: [i18n], stubs } })

describe('RoomScreen 그룹 방', () => {

  it('방에 나만 있어도(offline 상태) 오프라인·나갔어요 안내 없이 텍스트를 쓸 수 있고 다시 연결 버튼이 없다', () => {
    const w = mountWith({ privateRooms: room('offline'), privateDevices: { [G]: [me] }, ipRoomDevices: [me, other] })
    expect(w.find('[data-testid="group-members"]').text()).toBe('아직 나만 있어요')
    expect(w.find('[data-testid="peer-offline-upload-note"]').exists()).toBe(false)
    expect(w.find('[data-testid="text-input"]').attributes('disabled')).toBeUndefined()
    expect(w.find('[data-testid="peer-left-notice"]').exists()).toBe(false)
    expect(w.find('[data-testid="pair-reinvite"]').exists()).toBe(false)
  })

  it('상태가 left여도 그룹 방은 나갔어요 화면이 되지 않는다', () => {
    const w = mountWith({ privateRooms: room('left'), privateDevices: { [G]: [me, other] }, ipRoomDevices: [me, other] })
    expect(w.find('[data-testid="peer-left-notice"]').exists()).toBe(false)
    expect(w.find('[data-testid="pair-reinvite"]').exists()).toBe(false)
  })


  it('pairEnabled가 꺼져 있으면 "＋ 방" 항목이 없다', async () => {
    const w = mountWith({ pairEnabled: false, privateRooms: [], scope: 'ip' })
    expect(w.find('[data-testid="group-create"]').exists()).toBe(false)
  })
})
