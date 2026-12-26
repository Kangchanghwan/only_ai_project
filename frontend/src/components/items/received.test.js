import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, enableAutoUnmount } from '@vue/test-utils'
import { ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import i18n, { setLocale } from '../../i18n'
import FileCard from './FileCard.vue'
import TextItemRow from './TextItemRow.vue'
import ReceivedDevices from './ReceivedDevices.vue'
import { useReceived } from '../../composables/items/useReceived'
import { socketService } from '../../services/socketService'
import { SENDER_CONTEXT_KEY } from '../../utils/senderContext'

const ME = { adj: 1, animal: 1 }
const device = (n) => ({ socketId: 's' + n, identity: { adj: n, animal: n }, deviceLabel: 'galaxy', browser: 'Chrome' })
const file = { name: 'a.pdf', url: 'https://x/a.pdf', size: 100, created: new Date().toISOString(), roomId: 'room-1', uploader: { socketId: 'me', identity: ME, deviceLabel: 'mac', browser: 'Chrome' } }

const card = (over = {}) => mount(FileCard, {
  props: { file: { ...file, ...over } },
  global: { plugins: [i18n], provide: { [SENDER_CONTEXT_KEY]: { mySocketId: ref('me'), myIdentity: ref(ME), devices: ref([]) } } },
  attachTo: document.body
})

enableAutoUnmount(afterEach)

describe('받음 표시', () => {
  const received = useReceived()
  beforeEach(async () => { setActivePinia(createPinia()); received.reset(); await setLocale('ko'); })

  it('받은 기기가 없으면 "나", 1대면 "받음", 2대면 "2대 받음"', async () => {
    const w = card()
    expect(w.get('[data-testid="sender-label"]').text()).toContain('나')
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(2) })
    await w.vm.$nextTick()
    expect(w.find('[data-testid="sender-label"]').exists()).toBe(false)
    expect(w.get('[data-testid="received-label"]').text()).toBe('받음')
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(3) })
    await w.vm.$nextTick()
    expect(w.get('[data-testid="received-label"]').text()).toBe('2대 받음')
  })

  it('같은 기기가 두 번 받거나 다시 연결해도 1대', () => {
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(2) })
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: { ...device(2), socketId: 'other' } })
    expect(received.of(file)).toHaveLength(1)
  })

  it('남이 보낸 파일과 다른 방의 같은 이름 파일에는 보이지 않는다', () => {
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(2) })
    expect(card({ uploader: device(5) }).find('[data-testid="received-label"]').exists()).toBe(false)
    expect(card({ roomId: 'room-2' }).find('[data-testid="received-label"]').exists()).toBe(false)
  })

  it('⋯ 메뉴 맨 위에 기기 이름이 나온다', async () => {
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(2) })
    const w = card()
    await w.get('.more-btn').trigger('click')
    expect(document.querySelector('[data-testid="received-devices"]').textContent).toContain('받은 기기 1대')
  })

  it('4대부터는 3대만 보이고 "외 N대"', () => {
    const w = mount(ReceivedDevices, { props: { devices: [2, 3, 4, 5, 6].map(device) }, global: { plugins: [i18n] } })
    expect(w.findAll('p')).toHaveLength(5)
    expect(w.get('[data-testid="received-more"]').text()).toBe('외 2대')
    expect(mount(ReceivedDevices, { props: { devices: [2, 3, 4].map(device) }, global: { plugins: [i18n] } }).find('[data-testid="received-more"]').exists()).toBe(false)
  })

  it('같은 이름으로 다시 올리면 처음부터 센다', () => {
    received.add({ roomId: 'room-1', fileNames: ['a.pdf'], from: device(2) })
    received.clear('room-1', 'a.pdf')
    expect(received.of(file)).toHaveLength(0)
  })

  it('이상한 값은 무시한다', () => {
    for (const p of [null, {}, { roomId: 1, fileNames: ['a'], from: {} }, { roomId: 'r', fileNames: 'a', from: {} }, { roomId: 'r', fileNames: ['a'] }]) received.add(p)
    expect(received.of({ roomId: 'r', name: 'a' })).toHaveLength(0)
  })

  it('방별로 묶어 알리고 전체 공유 파일은 알리지 않는다', () => {
    const emit = vi.fn()
    socketService.socket = { connected: true, emit }
    socketService.globalRoomId.value = 'room-shared'
    socketService.notifyReceived([{ roomId: 'r1', name: 'a' }, { roomId: 'r1', name: 'b' }, { roomId: 'room-shared', name: 'c' }])
    expect(emit.mock.calls).toEqual([['file-received', { roomId: 'r1', fileNames: ['a', 'b'] }]])
    socketService.socket = null
    socketService.globalRoomId.value = null
  })
})

describe('텍스트의 "열기"', () => {
  const row = (content) => mount(TextItemRow, { props: { text: { id: '1', content, timestamp: Date.now() } }, global: { plugins: [i18n] } })
  it('웹 주소 하나뿐일 때만 보이고 새 탭으로 연다', () => {
    const a = row('https://example.com/a').get('[data-testid="text-open-link"]')
    expect(a.attributes()).toMatchObject({ href: 'https://example.com/a', target: '_blank' })
    expect(a.attributes('rel')).toContain('noopener')
    expect(row('참고 https://example.com/a').find('[data-testid="text-open-link"]').exists()).toBe(false)
    expect(row('javascript:alert(1)').find('[data-testid="text-open-link"]').exists()).toBe(false)
  })
})
