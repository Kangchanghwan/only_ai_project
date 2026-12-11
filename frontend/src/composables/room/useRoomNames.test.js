// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { usePrivateRooms } from './usePrivateRooms.js'
import { useRoomNames } from './useRoomNames.js'
import { useLockState } from '../items/useLockState.js'
import { newRoomSecret } from '../../utils/pairCrypto.js'
import { createMemoryPrivateRoomStore } from '../../utils/privateRoomDb.js'

beforeAll(() => { if (!globalThis.crypto?.subtle) globalThis.crypto = webcrypto })
const G = 'prv-g-' + 'ab12'.repeat(6)

describe('useRoomNames (방 이름 암호화 전달)', () => {
  const pr = usePrivateRooms()
  let secret, store
  beforeEach(async () => {
    store = createMemoryPrivateRoomStore(); pr.setStore(store); pr.resetPrivateRooms(); useLockState().resetLockState()
    secret = newRoomSecret()
    await pr.addRoom({ roomId: G, roomSecret: secret, ticket: 't', name: '자동 이름' })
  })

  it('바꾼 이름은 방 키로 암호화해 서버로 보내고(평문 없음) 로컬과 저장소에 남긴다', async () => {
    const sent = []
    const socket = { renameRoom: vi.fn(async (roomId, enc) => { sent.push([roomId, enc]); return { ok: true, at: 1234 } }) }
    const rn = useRoomNames({ privateRooms: pr, socket })
    expect(await rn.renameRoom(G, '  새 이름  ')).toBe('ok')
    expect(sent).toHaveLength(1)
    expect(JSON.stringify(sent[0])).not.toContain('새 이름')
    expect(await pr.decryptFor(G, sent[0][1])).toBe('새 이름')
    expect(pr.rooms[0].name).toBe('새 이름')
    expect(pr.rooms[0].nameAt).toBe(1234)
    await new Promise((r) => setTimeout(r, 10))
    const [saved] = await store.load()
    expect(saved.name).toBe('새 이름')
    expect(saved.nameAt).toBe(1234)
  })

  it('빈 이름은 거절, 30자로 자르고, 서버 실패는 failed', async () => {
    const socket = { renameRoom: vi.fn(async () => ({ ok: false })) }
    const rn = useRoomNames({ privateRooms: pr, socket })
    expect(await rn.renameRoom(G, '   ')).toBe('empty')
    expect(socket.renameRoom).not.toHaveBeenCalled()
    expect(await rn.renameRoom(G, '가'.repeat(50))).toBe('failed')
    expect(Array.from(pr.rooms[0].name)).toHaveLength(30)
  })

  it('다른 기기가 보낸 암호문을 복호화해 반영하고, 오래된 값·복호화 실패·다른 방 키는 무시한다', async () => {
    const rn = useRoomNames({ privateRooms: pr, socket: {} })
    const enc = await pr.encryptFor(G, '친구가 바꾼 이름')
    expect(await rn.applyRemote(G, { enc, at: 100 })).toBe(true)
    expect(pr.rooms[0].name).toBe('친구가 바꾼 이름')
    const older = await pr.encryptFor(G, '더 옛날')
    expect(await rn.applyRemote(G, { enc: older, at: 50 })).toBe(false)
    expect(await rn.applyRemote(G, { enc: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, at: 200 })).toBe(false)
    expect(await rn.applyRemote(G, { enc: { v: 9 }, at: 300 })).toBe(false)
    expect(await rn.applyRemote('prv-g-' + 'ff'.repeat(12), { enc, at: 400 })).toBe(false)
    expect(pr.rooms[0].name).toBe('친구가 바꾼 이름')
  })

  it('입장 응답: 서버에 이름이 있으면 받고, 없는데 내가 받아 둔 암호문이 있으면 서버에 다시 올린다', async () => {
    const socket = { renameRoom: vi.fn(async () => ({ ok: true })) }
    const rn = useRoomNames({ privateRooms: pr, socket })
    await rn.syncEntry({ roomId: G, name: { enc: await pr.encryptFor(G, '서버 이름'), at: 10 } })
    expect(pr.rooms[0].name).toBe('서버 이름')
    await rn.syncEntry({ roomId: G })
    expect(socket.renameRoom).toHaveBeenCalledTimes(1)
    const [id, , at] = socket.renameRoom.mock.calls[0]
    expect([id, at]).toEqual([G, 10])
  })
})
