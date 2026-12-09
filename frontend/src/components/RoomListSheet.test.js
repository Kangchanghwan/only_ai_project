import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import RoomListSheet from './RoomListSheet.vue'
import RoomRenameSheet from './RoomRenameSheet.vue'
import RoomAddSheet from './RoomAddSheet.vue'
import i18n from '../i18n/index.js'

const idn = (n) => ({ adj: n, animal: n })
const row = (roomId, label, extra = {}) => ({ roomId, label, isGroup: true, peer: null, members: [], online: 0, current: false, stale: false, ...extra })
const rooms = () => [
  row('prv-g-a', '다정한 고래의 방', { members: [{ identity: idn(1), online: true }], online: 2, connected: true, current: true }),
  row('prv-g-b', '다정한 고래의 방 2', { stale: true, connected: true }),
  row('prv-g-c', '회의실', { stale: true })
]
const opts = { global: { plugins: [i18n] }, attachTo: document.body }
const q = (sel) => document.body.querySelector(`[data-testid="${sel}"]`)
const qa = (sel) => Array.from(document.body.querySelectorAll(`[data-testid="${sel}"]`))
let w
afterEach(() => { w?.unmount(); w = null; document.body.innerHTML = '' })

describe('RoomListSheet', () => {
  it('내 방 줄마다 이름과 접속 대수를 보이고, 줄을 누르면 select', async () => {
    i18n.global.locale.value = 'ko'
    w = mount(RoomListSheet, { ...opts, props: { open: true, rooms: rooms() } })
    const names = qa('room-list-name').map((e) => e.textContent)
    expect(names).toEqual(['다정한 고래의 방', '다정한 고래의 방 2', '회의실'])
    expect(qa('room-list-online').map((e) => e.textContent)).toEqual(['다른 기기 2대 접속 중', '아직 나만 있어요', '지금 접속한 기기 없음'])
    qa('room-list-row-main')[2].click()
    expect(w.emitted('select')).toEqual([['prv-g-c']])
  })

  it('⋯ 메뉴: 이름 바꾸기는 rename, 나가기는 확인 한 번 뒤에 leave([id])', async () => {
    w = mount(RoomListSheet, { ...opts, props: { open: true, rooms: rooms() } })
    qa('room-list-menu')[2].click(); await w.vm.$nextTick()
    q('room-list-rename').click(); await w.vm.$nextTick()
    expect(w.emitted('rename')).toEqual([['prv-g-c']])
    qa('room-list-menu')[1].click(); await w.vm.$nextTick()
    q('room-list-leave').click(); await w.vm.$nextTick()
    expect(w.emitted('leave')).toBeUndefined()
    expect(q('room-list-confirm')).toBeTruthy()
    q('room-list-confirm-ok').click(); await w.vm.$nextTick()
    expect(w.emitted('leave')).toEqual([[['prv-g-b']]])
  })

  it('선택 모드: 여러 개를 고르고 "선택한 방 나가기 (N)" → 확인 → leave(ids)', async () => {
    w = mount(RoomListSheet, { ...opts, props: { open: true, rooms: rooms() } })
    q('room-list-select').click(); await w.vm.$nextTick()
    expect(q('room-list-leave-selected').disabled).toBe(true)
    expect(qa('room-list-menu')).toHaveLength(0)
    // 줄마다 진짜 체크박스가 있고 줄 이름이 라벨로 연결돼 있다
    const checks = qa('room-list-check')
    expect(checks).toHaveLength(3)
    expect(checks[0].type).toBe('checkbox')
    expect(checks[0].closest('label').textContent).toContain('다정한 고래의 방')
    checks[0].closest('label').click(); checks[2].closest('label').click(); await w.vm.$nextTick()
    expect(checks[0].checked).toBe(true)
    expect(w.emitted('select')).toBeUndefined()
    expect(q('room-list-leave-selected').textContent).toBe('선택한 방 나가기 (2)')
    q('room-list-leave-selected').click(); await w.vm.$nextTick()
    q('room-list-confirm-ok').click(); await w.vm.$nextTick()
    expect(w.emitted('leave')).toEqual([[['prv-g-a', 'prv-g-c']]])
  })

  it('빈 방 정리: 오래된 빈 방 수를 버튼에 보이고 확인 뒤 그 방들만 leave. 없으면 버튼이 없다', async () => {
    w = mount(RoomListSheet, { ...opts, props: { open: true, rooms: rooms() } })
    expect(q('room-list-cleanup').textContent).toBe('빈 방 2개 정리')
    q('room-list-cleanup').click(); await w.vm.$nextTick()
    q('room-list-confirm-ok').click(); await w.vm.$nextTick()
    expect(w.emitted('leave')).toEqual([[['prv-g-b', 'prv-g-c']]])
    await w.setProps({ rooms: [rooms()[0]] })
    expect(q('room-list-cleanup')).toBeNull()
  })

  it('맨 아래 "새 방 만들기"는 create', async () => {
    w = mount(RoomListSheet, { ...opts, props: { open: true, rooms: rooms() } })
    expect(q('room-list-create').textContent).toContain('새 방 만들기')
    q('room-list-create').click()
    expect(w.emitted('create')).toHaveLength(1)
  })
})

describe('RoomRenameSheet', () => {
  it('현재 이름을 채우고, 앞뒤 공백을 지운 이름을 save로 올린다. 비면 저장할 수 없다', async () => {
    i18n.global.locale.value = 'ko'
    w = mount(RoomRenameSheet, { ...opts, props: { open: true, name: '옛 이름' } })
    await w.vm.$nextTick()
    const input = q('room-rename-input')
    expect(input.value).toBe('옛 이름')
    expect(input.maxLength).toBe(30)
    input.value = '   '; input.dispatchEvent(new Event('input')); await w.vm.$nextTick()
    expect(q('room-rename-save').disabled).toBe(true)
    input.value = '  새 이름  '; input.dispatchEvent(new Event('input')); await w.vm.$nextTick()
    q('room-rename-save').click(); await w.vm.$nextTick()
    expect(w.emitted('save')).toEqual([['새 이름']])
  })
})

describe('RoomAddSheet 이름 입력', () => {
  it('이름을 비우면 빈 문자열(자동 이름), 쓰면 정리된 이름으로 create', async () => {
    i18n.global.locale.value = 'ko'
    w = mount(RoomAddSheet, { ...opts, props: { open: true } })
    await w.vm.$nextTick()
    q('room-add-create').click()
    const input = q('room-add-name')
    input.value = ' 우리 집 '; input.dispatchEvent(new Event('input')); await w.vm.$nextTick()
    q('room-add-create').click()
    expect(w.emitted('create')).toEqual([[''], ['우리 집']])
  })
})
