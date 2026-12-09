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

  it('나를 뺀 접속 기기만 보이고 접속자 수도 나를 빼고 센다', () => {
    const { api } = make([dev('me', 0), dev('a', 1), dev('b', 2)])
    expect(api.membersOf(G).map((m) => m.identity.animal)).toEqual([1, 2])
    expect(api.onlineCount(G)).toBe(2)
  })

  it('상대가 나가면 화면에는 보이지 않고(접속 중만 표시), 본 적이 있다는 기록만 남는다 (빈 방 정리 후보에서 뺀다)', async () => {
    const { api, privateDevices } = make([dev('me', 0), dev('a', 1)])
    await nextTick()
    privateDevices.value = { [G]: [dev('me', 0)] }
    await nextTick()
    expect(api.membersOf(G)).toEqual([])
    expect(api.hasKnown(G)).toBe(true)
    expect(JSON.parse(localStorage.getItem('cs_room_peers_v1'))[G]).toEqual([{ adj: 1, animal: 1 }])
    expect(make([dev('me', 0)]).api.hasKnown(G)).toBe(true)
  })

  it('아무도 본 적 없으면 빈 목록이고 알려진 구성원도 없다', () => {
    const { api } = make([dev('me', 0)])
    expect(api.membersOf(G)).toEqual([])
    expect(api.hasKnown(G)).toBe(false)
  })
})
