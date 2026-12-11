import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
import WakeQrPanel from '../devices/WakeQrPanel.vue'
import i18n from '../../i18n/index.js'

const G = 'prv-g-' + 'ab12'.repeat(6)
const room = { roomId: G, name: '우리 방', status: 'online', peer: null }
const opts = { global: { plugins: [i18n] } }

describe('PrivateRoomStrip 이름 바꾸기', () => {
  it('제목 옆 ✎와 ⋯ 메뉴의 "이름 바꾸기"가 rename(roomId)을 올린다', async () => {
    i18n.global.locale.value = 'ko'
    const w = mount(PrivateRoomStrip, { ...opts, props: { room } })
    await w.find('[data-testid="room-rename"]').trigger('click')
    await w.find('[data-testid="private-menu"]').trigger('click')
    expect(w.find('[data-testid="private-rename"]').text()).toBe('이름 바꾸기')
    await w.find('[data-testid="private-rename"]').trigger('click')
    expect(w.emitted('rename')).toEqual([[G], [G]])
  })
  it('1:1 예전 방에는 이름 바꾸기가 없다', () => {
    const w = mount(PrivateRoomStrip, { ...opts, props: { room: { roomId: 'prv-' + 'cd34'.repeat(6), status: 'online', peer: { socketId: 'x', identity: { adj: 1, animal: 1 } } } } })
    expect(w.find('[data-testid="room-rename"]').exists()).toBe(false)
  })
  it('방 앞 아바타: 접속 중인 기기가 없으면 회색 방 아이콘, 있으면 최대 5개(넘으면 …)', () => {
    const empty = mount(PrivateRoomStrip, { ...opts, props: { room, members: [] } })
    expect(empty.find('[data-testid="group-tab-icon"]').exists()).toBe(true)
    const m = (n) => ({ identity: { adj: n, animal: n } })
    const some = mount(PrivateRoomStrip, { ...opts, props: { room, members: [m(1), m(2), m(3), m(4), m(5), m(6)] } })
    expect(some.findAll('[data-testid="room-avatar"]')).toHaveLength(5)
    expect(some.find('[data-testid="room-avatars-ellipsis"]').exists()).toBe(true)
    // 나는 맨 앞에 온다(머리글과 같은 규칙)
    const withMe = mount(PrivateRoomStrip, { ...opts, props: { room, members: [m(2), m(3)], me: { socketId: 's1', identity: { adj: 1, animal: 1 } } } })
    expect(withMe.findAll('[data-testid="room-avatar"]')).toHaveLength(3)
  })
})

describe('WakeQrPanel 큰 QR', () => {
  it('large면 화면 폭 70%(최대 280px)로 그린다', async () => {
    const w = mount(WakeQrPanel, { props: { qrUrl: 'https://example.com/x', size: 'large' } })
    const box = w.find('[data-testid="wake-qr-img"], div[aria-hidden="true"]')
    expect(box.classes().join(' ')).toContain('min(70vw,280px)')
  })
})
