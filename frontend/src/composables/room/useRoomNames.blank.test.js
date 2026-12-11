// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { usePrivateRooms } from './usePrivateRooms.js'
import { useRoomNames } from './useRoomNames.js'
import { useGroupRooms } from './useGroupRooms.js'
import { useLockState } from '../items/useLockState.js'
import { newRoomSecret } from '../../utils/pairCrypto.js'
import { createMemoryPrivateRoomStore } from '../../utils/privateRoomDb.js'
import { roomDisplayName } from '../../utils/roomDisplayName.js'

beforeAll(() => { if (!globalThis.crypto?.subtle) globalThis.crypto = webcrypto })
const gid = (c) => 'prv-g-' + c.repeat(24)

describe('방을 만들거나 다시 들어와도 기존 방 이름이 비지 않는다', () => {
  const pr = usePrivateRooms()
  let store
  beforeEach(async () => {
    store = createMemoryPrivateRoomStore(); pr.setStore(store); pr.resetPrivateRooms(); useLockState().resetLockState()
    for (const [i, c] of ['a', 'b', 'c', 'd', 'e'].entries()) await pr.addRoom({ roomId: gid(c), roomSecret: newRoomSecret(), ticket: 't' + i, name: '고래의 방' })
  })
  const labels = () => pr.rooms.map((r) => roomDisplayName(pr.rooms, r.roomId, '이름 없는 방'))
  const before = ['고래의 방', '고래의 방 2', '고래의 방 3', '고래의 방 4', '고래의 방 5']

  it('입장 응답의 name이 없거나 null·빈 값·엉뚱한 값이어도 이름을 덮어쓰지 않는다 (서버에 암호문 이름이 없는 방)', async () => {
    const rn = useRoomNames({ privateRooms: pr, socket: {} })
    for (const name of [undefined, null, '', {}, { at: 5 }, { enc: null, at: 5 }, { enc: { v: 1, iv: 'x', ct: 'y' }, at: 5 }, { enc: 'zzz', at: 'x' }]) {
      for (const c of ['a', 'b', 'c', 'd', 'e']) await rn.syncEntry({ roomId: gid(c), name })
    }
    for (const bad of [undefined, null, '', {}, { at: 1 }]) await rn.applyRemote(gid('a'), bad)
    expect(labels()).toEqual(before)
    expect(pr.rooms.every((r) => r.name === '고래의 방')).toBe(true)
  })

  it('다른 방의 room-name 알림(방 ID가 다름)은 그 방에만 적용되고 기존 방 이름은 그대로다', async () => {
    const rn = useRoomNames({ privateRooms: pr, socket: {} })
    const enc = await pr.encryptFor(gid('c'), '새 이름')
    await rn.applyRemote(gid('a'), { enc, at: 10 }) // c의 키로 만든 암호문을 a에: 복호화 실패 → 무시
    await rn.applyRemote(gid('f'), { enc, at: 10 }) // 모르는 방: 무시
    expect(labels()).toEqual(before)
    await rn.applyRemote(gid('c'), { enc, at: 10 })
    expect(labels()).toEqual(['고래의 방', '고래의 방 2', '새 이름', '고래의 방 3', '고래의 방 4'])
  })

  it('새 방을 만들면(이름 올리기와 서버 알림 포함) 기존 방 이름은 하나도 바뀌지 않는다', async () => {
    const created = gid('f')
    const handlers = {}
    const socket = {
      createPrivate: vi.fn(async () => ({ ok: true, roomId: created, ticket: 'tk' })),
      renameRoom: vi.fn(async (roomId, enc) => { await handlers.onName?.({ roomId, name: { enc, at: 99 } }); return { ok: true, at: 99 } })
    }
    const rn = useRoomNames({ privateRooms: pr, socket })
    handlers.onName = (p) => rn.applyRemote(p.roomId, p.name)
    const notify = { showError: vi.fn(), showInfo: vi.fn(), showSuccess: vi.fn() }
    const g = useGroupRooms({ privateRooms: pr, socket, notify, t: (k, p) => (p?.name ? `${p.name}의 방` : k), getMyName: () => '나', roomNames: rn, getRoomDevices: () => null })
    await g.createRoom('테스트 방')
    expect(pr.rooms).toHaveLength(6)
    expect(labels()).toEqual([...before, '테스트 방'])
    await g.createRoom('')
    expect(labels().slice(0, 5)).toEqual(before)
    expect(labels().every((l) => l.length > 0)).toBe(true)
  })
})
