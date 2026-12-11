import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computed, ref, nextTick } from 'vue'
import { useLockStore } from './lock'
import { useRoomStore } from './room'
import { useUnreadStore, arrivalCount } from './unread'
import { useItemsStore } from './items'
import { useDevicesStore } from './devices'
import { attachSocketBridge } from '../services/socketBridge'

const mockDevices = { ip: ref([]), global: ref([]), prv: ref({}), me: ref('me') }
vi.mock('../composables/room/useSocket', () => ({
  useSocket: () => ({ ipRoomDevices: mockDevices.ip, globalRoomDevices: mockDevices.global, privateRoomDevices: mockDevices.prv, mySocketId: mockDevices.me, myIdentity: ref(null) })
}))

// 목록을 시험에서 직접 채우기 위해 useFileManager 를 가짜로 바꾼다
vi.mock('../composables/items/useFileManager', () => ({ useFileManager: () => ({ files: ref([]) }) }))

beforeEach(() => { sessionStorage.clear(); localStorage.removeItem('share-scope') })

describe('useLockStore', () => {
  it('열쇠를 기억하면 그것을 읽는 computed 가 다시 계산된다 (예전 version 편법 없이)', () => {
    const lock = useLockStore()
    const has = computed(() => !!lock.keyFor('saltA'))
    expect(has.value).toBe(false)
    lock.rememberKey('saltA', 'k', 'v')
    expect(has.value).toBe(true)
    const del = computed(() => !!lock.deleteKeyFor('r', 'id'))
    expect(del.value).toBe(false)
    lock.rememberDeleteKey('r', 'id', 'dk')
    expect(del.value).toBe(true)
  })
  it('잠금을 켜면 sessionStorage 에 표시만 남고(키 형식 유지) 비밀번호·열쇠는 남지 않는다', async () => {
    const lock = useLockStore(); lock.resetLockState()
    await lock.setLock('ip', 'pw1234')
    expect(sessionStorage.getItem('lock-was-on:ip')).toBe('1')
    expect(Object.values(sessionStorage).join('')).not.toContain('pw1234')
    expect(lock.isLocked('ip')).toBe(true)
    lock.resetLockState()
  })
})

describe('useRoomStore', () => {
  it('범위를 바꾸면 activeRoomId 가 그 방의 id 로 바뀐다', () => {
    const room = useRoomStore()
    room.roomManager.setRooms({ globalRoomId: 'G', ipRoomId: 'I' })
    expect(room.ipRoomId).toBe('I'); expect(room.globalRoomId).toBe('G')
    room.shareScope.setScope('global')
    expect(room.scope).toBe('global'); expect(room.activeRoomId).toBe('G')
    room.shareScope.setScope('ip', { remember: false })
    expect(room.activeRoomId).toBe('I')
    expect(room.activePrivateRoomId).toBeNull()
  })
})

describe('useUnreadStore · arrivalCount', () => {
  it('방별로 세고, 공유 탭에서 지우면 0, 다른 방 여부(hasOthers), 저장 형식 유지', () => {
    const u = useUnreadStore()
    u.bump('r1', 2); u.bump('r2')
    expect(u.countFor('r1')).toBe(2); expect(u.hasOthers('r1')).toBe(true); expect(u.total).toBe(3)
    expect(JSON.parse(sessionStorage.getItem('cs_nav_unread_v1'))).toEqual({ r1: 2, r2: 1 })
    u.clear('r1'); u.clear('r2')
    expect(u.hasOthers('r1')).toBe(false); expect(u.total).toBe(0)
  })
  it('세는 규칙: 텍스트 1, 파일은 files.length, 내 전송·그 밖의 종류는 0', () => {
    expect(arrivalCount({ type: 'text-shared', sender: { socketId: 'x' } }, 'me')).toBe(1)
    expect(arrivalCount({ type: 'file-uploaded', files: [1, 2], sender: { socketId: 'x' } }, 'me')).toBe(2)
    expect(arrivalCount({ type: 'text-shared', sender: { socketId: 'me' } }, 'me')).toBe(0)
    expect(arrivalCount({ type: 'files-cleared' }, 'me')).toBe(0)
  })
})

describe('socketBridge', () => {
  const mk = () => {
    let cb
    const socket = { onMessage: (f) => { cb = f; return () => {} }, mySocketId: { value: 'me' } }
    const calls = []
    const unread = { bump: vi.fn() }
    attachSocketBridge({
      socket, unread, isMyRoom: (id) => id === 'R',
      handlers: { 'private-left': (m) => calls.push(['pl', m.type]), default: (m) => calls.push(['d', m.type]), 'file-uploaded': (m) => calls.push(['f', m.type]) }
    })
    return { send: (m) => cb(m), calls, unread }
  }
  it('방 검사 전 종류는 먼저 넘기고, 내 방이 아니면 버리고, 새 항목은 세고 종류별로 넘긴다', () => {
    const { send, calls, unread } = mk()
    send(null); send('x')
    send({ type: 'private-left', roomId: 'Z' })
    send({ type: 'text-shared', roomId: 'OTHER', sender: {} })
    send({ type: 'text-shared', roomId: 'R', sender: { socketId: 'a' } })
    send({ type: 'file-uploaded', roomId: 'R', files: [1, 2, 3], sender: { socketId: 'a' } })
    send({ type: 'text-shared', roomId: 'R', sender: { socketId: 'me' } })
    expect(calls).toEqual([['pl', 'private-left'], ['d', 'text-shared'], ['f', 'file-uploaded'], ['d', 'text-shared']])
    expect(unread.bump.mock.calls).toEqual([['R', 1], ['R', 3]])
  })
})

describe('useItemsStore · useDevicesStore', () => {
  it('지금 방의 파일·글만 세고 되돌리기 대기 글은 뺀다', async () => {
    const room = useRoomStore(); const items = useItemsStore()
    room.roomManager.setRooms({ globalRoomId: 'G', ipRoomId: 'I' })
    room.shareScope.setScope('ip', { remember: false })
    items.fileManager.files.value = [{ name: 'a', roomId: 'I' }, { name: 'b', roomId: 'G' }, { name: 'c', roomId: 'I' }]
    items.textShare.sharedTexts.value = [{ id: 't1', roomId: 'I' }, { id: 't2', roomId: 'I' }, { id: 't3', roomId: 'G' }]
    expect(items.headerCounts).toEqual({ texts: 2, files: 2 })
    items.setHiddenTextIds(['t1'])
    expect(items.textCount).toBe(1)
    room.shareScope.setScope('global', { remember: false })
    expect(items.headerCounts).toEqual({ texts: 1, files: 1 })
  })
  it('텍스트를 받을 다른 기기 수는 지금 범위 기준(나 제외)', () => {
    const room = useRoomStore(); const dev = useDevicesStore()
    room.shareScope.setScope('ip', { remember: false })
    mockDevices.ip.value = [{ socketId: 'me' }, { socketId: 'a' }, { socketId: 'b' }]
    mockDevices.global.value = [{ socketId: 'me' }]
    expect(dev.textReceiverCount).toBe(2)
    room.shareScope.setScope('global', { remember: false })
    expect(dev.textReceiverCount).toBe(0)
  })
})
