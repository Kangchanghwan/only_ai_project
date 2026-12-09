import { describe, it, expect, beforeEach } from 'vitest'
import { ref, nextTick } from 'vue'
import { useRoomMembers } from './useRoomMembers.js'

const G = 'prv-g-' + 'ab12'.repeat(6)
const dev = (socketId, n) => ({ socketId, identity: { adj: n, animal: n } })

describe('useRoomMembers', () => {
  beforeEach(() => localStorage.clear())
  const make = (devices) => {
    const privateDevices = ref({ [G]: devices })
    const api = useRoomMembers({ privateDevices: () => privateDevices.value, mySocketId: () => 'me', myIdentity: () => ({ adj: 0, animal: 0 }), roomIds: () => [G] })
    return { api, privateDevices }
  }

  it('나를 뺀 접속 기기만 online으로 보이고 접속자 수도 나를 빼고 센다', () => {
    const { api } = make([dev('me', 0), dev('a', 1), dev('b', 2)])
    expect(api.membersOf(G).map((m) => [m.identity.animal, m.online])).toEqual([[1, true], [2, true]])
    expect(api.onlineCount(G)).toBe(2)
  })

  it('상대가 나가면 마지막으로 본 아바타를 offline으로 남기고(localStorage), 새로 시작해도 이어진다', async () => {
    const { api, privateDevices } = make([dev('me', 0), dev('a', 1)])
    await nextTick()
    privateDevices.value = { [G]: [dev('me', 0)] }
    await nextTick()
    expect(api.membersOf(G).map((m) => [m.identity.animal, m.online])).toEqual([[1, false]])
    expect(JSON.parse(localStorage.getItem('cs_room_peers_v1'))[G]).toEqual([{ adj: 1, animal: 1 }])
    const again = make([dev('me', 0)])
    expect(again.api.membersOf(G).map((m) => m.online)).toEqual([false])
  })

  it('아무도 본 적 없으면 빈 목록(빈 동그라미)', () => {
    expect(make([dev('me', 0)]).api.membersOf(G)).toEqual([])
  })
})
