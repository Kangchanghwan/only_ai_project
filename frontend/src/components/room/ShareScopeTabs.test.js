import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ShareScopeTabs from './ShareScopeTabs.vue'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
import i18n from '../../i18n/index.js'
import { useLockState } from '../../composables/items/useLockState'

const opts = { global: { plugins: [i18n] }, attachTo: document.body }
const G = 'prv-g-' + 'ab12'.repeat(6)
const grp = (id = G, name = '우리 방') => ({ roomId: id, name, status: 'online', peer: null })
const one = (id = 'prv-a', animal = 1) => ({ roomId: id, status: 'online', peer: { socketId: id, identity: { adj: 1, animal } } })
const tabs = (w) => w.findAll('[role="tab"]')

import { useUnreadStore } from '../../stores/unread'
import MyRoomsModal from '../sheets/MyRoomsModal.vue'
import { useOverlayStore } from '../../stores/overlay'

describe('ShareScopeTabs (PC 탭 줄: 같은 네트워크 · 전체 공유 · 세 번째 칸)', () => {
  it('방 0개: 세 번째 칸 자리에 "+ 새 방 만들기" 버튼(탭 아님), 오른쪽 "+ 새 방"은 없다', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: true, privateRooms: [] } })
    expect(tabs(w).map((t) => t.attributes('data-testid'))).toEqual(['scope-option-ip', 'scope-option-global'])
    const b = w.get('[data-testid="group-create"]')
    expect(b.text()).toBe('+ 새 방 만들기')
    expect(b.attributes('role')).toBeUndefined()
    expect(b.classes()).toEqual(expect.arrayContaining(['border', 'rounded-none', 'min-h-[36px]']))
    expect(b.classes().join(' ')).toContain('border-[var(--color-bar-new-border)]')
    expect(w.find('[data-testid="room-new-short"]').exists()).toBe(false)
    await b.trigger('click')
    expect(w.emitted('group-create')).toHaveLength(1)
  })
  it('groupCreate가 꺼지면 새 방 버튼이 없다', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: false, privateRooms: [] } })
    expect(w.find('[data-testid="group-create"]').exists()).toBe(false)
  })
  it('방 1개: 세 번째 칸이 그 방 탭(누르면 그 방으로), 오른쪽에 "+ 새 방"', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: true, privateRooms: [grp()] } })
    expect(tabs(w)).toHaveLength(3)
    const t3 = w.get('[data-testid="private-tab-option"]')
    expect(t3.text()).toContain('우리 방')
    await t3.trigger('click')
    expect(w.emitted('select')[0]).toEqual(['prv:' + G])
    const n = w.get('[data-testid="room-new-short"]')
    expect(n.text()).toBe('+ 새 방')
    expect(n.classes()).toContain('ml-auto')
    await n.trigger('click')
    expect(w.emitted('group-create')).toHaveLength(1)
    expect(w.find('[data-testid="room-list-open"]').exists()).toBe(false)
  })
  it('방 2개 이상: "내 방 N ▾"(방 밖) / 현재 방 이름 ▾(방 안), 누르면 rooms-open, 오른쪽 "+ 새 방"', async () => {
    const rooms = [grp(), one()]
    const out = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: true, privateRooms: rooms } })
    const btn = out.get('[data-testid="room-list-open"]')
    expect(btn.text()).toContain('내 방 2')
    expect(btn.text()).not.toContain('▾')
    expect(btn.get('[data-testid="icon-chevron"]').attributes('data-dir')).toBe('down')
    await btn.trigger('click')
    expect(out.emitted('rooms-open')).toHaveLength(1)
    expect(out.find('[data-testid="room-new-short"]').exists()).toBe(true)
    expect(out.findAll('[data-testid="private-tab-option"]')).toHaveLength(0)
    const inside = mount(ShareScopeTabs, { ...opts, props: { scope: 'prv:' + G, groupCreate: true, privateRooms: rooms } })
    expect(inside.get('[data-testid="room-list-open-label"]').text()).toBe('우리 방')
    expect(inside.get('[data-testid="room-list-open"]').attributes('aria-selected')).toBe('true')
  })
  it('방 2개 이상: 지금 방이 아닌 방에 새 항목이 있으면 코랄 7px 점', () => {
    const unread = useUnreadStore()
    const rooms = [grp(), one('prv-a')]
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'prv:' + G, groupCreate: true, privateRooms: rooms } })
    expect(w.find('[data-testid="room-list-dot"]').exists()).toBe(false)
    unread.bump('prv-a', 2)
    return w.vm.$nextTick().then(() => {
      const d = w.get('[data-testid="room-list-dot"]')
      expect(d.classes()).toEqual(expect.arrayContaining(['bg-primary', 'w-[7px]', 'h-[7px]']))
      unread.clear('prv-a')
    })
  })
  it('탭 모양: 13px, 선택은 3px 밑줄+옅은 바탕, 방 탭은 파랑 밑줄, 전체 공유 아이콘은 초록', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'prv:' + G, groupCreate: true, privateRooms: [grp()] } })
    const [ip, gl, room] = tabs(w)
    expect(ip.classes().join(' ')).toContain('text-[13px]')
    expect(ip.classes().join(' ')).toContain('text-[var(--color-bar-dim)]')
    expect(ip.classes()).toContain('border-transparent')
    expect(room.classes().join(' ')).toContain('border-[var(--color-bar-room)]')
    expect(room.classes().join(' ')).toContain('border-b-[3px]')
    expect(gl.get('[data-testid="scope-icon-global"]').classes().join(' ')).toContain('--color-bar-green')
    const ipSel = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [] } })
    expect(tabs(ipSel)[0].classes().join(' ')).toContain('border-[var(--color-bar-tab-sel)]')
    expect(tabs(ipSel)[0].classes()).toContain('font-extrabold')
  })
  it('탭을 누르면 select를 올린다 (ip/global/prv:)', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [grp()] } })
    await tabs(w)[1].trigger('click')
    await tabs(w)[2].trigger('click')
    expect(w.emitted('select').map((e) => e[0])).toEqual(['global', 'prv:' + G])
  })
  it('키보드: 선택된 탭만 tabindex 0, → 는 다음 탭, 끝에서 처음으로', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [grp()] } })
    expect(tabs(w).map((t) => t.attributes('tabindex'))).toEqual(['0', '-1', '-1'])
    await tabs(w)[0].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('select')[0]).toEqual(['global'])
    await tabs(w)[2].trigger('keydown', { key: 'ArrowRight' })
    expect(w.emitted('select').at(-1)).toEqual(['ip'])
  })
  it('잠금 표시: 잠긴 범위 탭 글자 앞에만 자물쇠', () => {
    const lock = useLockState()
    lock.lockedScopes = undefined
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [] } })
    expect(w.find('[data-testid="scope-lock-ip"]').exists()).toBe(lock.isLocked('ip'))
  })
  it('이름 없는 그룹 방은 "이름 없는 방"', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [grp(G, '')] } })
    expect(w.get('[data-testid="group-tab-name"]').text()).toBe('이름 없는 방')
  })
})

describe('내 방 모달', () => {
  const rows = [
    { roomId: G, label: '우리 방', isGroup: true, peer: null, members: [], online: 2, connected: true, deviceCount: 3, current: true },
    { roomId: 'prv-a', label: '토끼', isGroup: false, peer: { identity: { adj: 1, animal: 1 } }, members: [], online: 0, connected: false, deviceCount: 0, current: false }
  ]
  const mk = (open = true) => mount(MyRoomsModal, { global: { plugins: [i18n] }, props: { open, rooms: rows }, attachTo: document.body })
  it('열리면 방 목록(현재 방 강조, 그룹 N대·1:1)과 맨 아래 [그림 코드 입력]만 있다', async () => {
    const w = mk()
    const list = document.querySelectorAll('[data-testid="my-rooms-row"]')
    expect(list).toHaveLength(2)
    expect(list[0].getAttribute('aria-current')).toBe('true')
    expect(list[0].textContent).toContain('기기 3대')
    expect(list[0].querySelector('[data-testid="my-rooms-kind"]').textContent).toBe('기기 3대') // 이름 아래가 아니라 오른쪽 끝
    expect(list[1].textContent).toContain('기기 0대')
    expect(document.querySelector('[data-testid="my-rooms-enter-code"]').textContent).toBe('그림 코드 입력')
    expect(document.querySelectorAll('[role="dialog"] button')).toHaveLength(4) // 닫기 + 방 2 + 코드 입력
    w.unmount()
  })
  it('방 줄을 누르면 select, 코드 입력은 enter-code, 새 항목 점은 현재 방 말고 다른 방에만', async () => {
    const unread = useUnreadStore()
    unread.bump('prv-a', 1); unread.bump(G, 1)
    const w = mk()
    expect(document.querySelectorAll('[data-testid="my-rooms-dot"]')).toHaveLength(1)
    document.querySelectorAll('[data-testid="my-rooms-row"]')[1].click()
    document.querySelector('[data-testid="my-rooms-enter-code"]').click()
    expect(w.emitted('select')[0]).toEqual(['prv-a'])
    expect(w.emitted('enter-code')).toHaveLength(1)
    unread.clear('prv-a'); unread.clear(G)
    w.unmount()
  })
  it('오버레이 스택: 열면 history 를 쌓고 뒤로 가기(popstate)로 닫힌다', async () => {
    const push = vi.spyOn(history, 'pushState')
    const w = mk(false)
    await w.setProps({ open: true })
    expect(push).toHaveBeenCalled()
    window.dispatchEvent(new PopStateEvent('popstate'))
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.emitted('close')).toBeTruthy()
    w.unmount()
    push.mockRestore()
  })
})

describe('PrivateRoomStrip', () => {
  it('상태를 글자와 data-status로 표시한다', () => {
    const expected = { online: '접속 중', offline: '오프라인', connecting: '연결 중…', left: '나갔어요' }
    for (const [status, text] of Object.entries(expected)) {
      const w = mount(PrivateRoomStrip, { ...opts, props: { room: { ...one(), status } } })
      const el = w.find('[data-testid="private-status"]')
      expect(el.text()).toBe(text)
      expect(el.attributes('data-status')).toBe(status)
    }
  })

  it('상대 이름/상태/암호화 안내를 보여 준다', () => {
    const w = mount(PrivateRoomStrip, { ...opts, props: { room: one() } })
    expect(w.find('[data-testid="private-strip-title"]').text()).toContain('쓰는 방')
    expect(w.text()).toContain('자동으로 암호화돼요')
  })

  it('연결 끊기는 메뉴 → 확인을 거쳐야 leave를 올린다', async () => {
    const w = mount(PrivateRoomStrip, { ...opts, props: { room: one() } })
    await w.find('[data-testid="private-menu"]').trigger('click')
    await w.find('[data-testid="private-leave"]').trigger('click')
    expect(w.emitted('leave')).toBeUndefined()
    await w.find('[data-testid="private-leave-ok"]').trigger('click')
    expect(w.emitted('leave')[0]).toEqual(['prv-a'])
  })
})

