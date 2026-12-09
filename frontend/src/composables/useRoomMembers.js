import { computed, reactive, watch } from 'vue'
import { isValidIdentity, sameIdentity } from '../utils/identity.js'
import { isMeDevice } from '../utils/devices.js'

const KEY = 'cs_room_peers_v1'
const MAX_PER_ROOM = 8
const MAX_ROOMS = 30

function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}')
    return o && typeof o === 'object' ? o : {}
  } catch { return {} }
}
function save(o) {
  try { localStorage.setItem(KEY, JSON.stringify(o)) } catch { /* 저장 못 해도 화면은 그대로 */ }
}
const slim = (id) => ({ adj: id.adj, animal: id.animal, ...(id.suffix != null ? { suffix: id.suffix } : {}) })

/**
 * 방마다 "나를 뺀" 구성원 목록. 지금 접속 중인 기기는 online, 예전에 본 기기는 마지막으로 본 아바타를 offline으로 이어 둔다.
 * 마지막으로 본 아바타는 이 기기의 localStorage에만 둔다.
 * @param {{ privateDevices: () => object, mySocketId: () => string|null, myIdentity: () => object|null, roomIds: () => string[] }} src
 * @returns {{ membersOf: (roomId: string) => Array<{identity: object, online: boolean, device: object}>, onlineCount: (roomId: string) => number }}
 */
export function useRoomMembers({ privateDevices, mySocketId, myIdentity, roomIds }) {
  const cache = reactive(load())

  const online = computed(() => {
    const out = {}
    const all = privateDevices() || {}
    for (const id of roomIds()) {
      const devs = Array.isArray(all[id]) ? all[id] : []
      out[id] = devs.filter((d) => !isMeDevice(d, mySocketId(), myIdentity()) && isValidIdentity(d?.identity))
    }
    return out
  })

  watch(online, (map) => {
    let changed = false
    for (const [roomId, devs] of Object.entries(map)) {
      if (devs.length === 0) continue
      const list = Array.isArray(cache[roomId]) ? [...cache[roomId]] : []
      for (const d of devs) {
        const i = list.findIndex((x) => sameIdentity(x, d.identity))
        const rec = slim(d.identity)
        if (i >= 0) { if (JSON.stringify(list[i]) !== JSON.stringify(rec)) { list[i] = rec; changed = true } }
        else { list.unshift(rec); changed = true }
      }
      if (changed) cache[roomId] = list.slice(0, MAX_PER_ROOM)
    }
    if (changed) {
      const keys = Object.keys(cache)
      for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ROOMS))) delete cache[k]
      save(JSON.parse(JSON.stringify(cache)))
    }
  }, { immediate: true, deep: true })

  function membersOf(roomId) {
    const on = online.value[roomId] || []
    const out = on.map((d) => ({ identity: d.identity, online: true, device: d }))
    for (const id of Array.isArray(cache[roomId]) ? cache[roomId] : []) {
      if (!isValidIdentity(id) || on.some((d) => sameIdentity(d.identity, id))) continue
      out.push({ identity: id, online: false, device: { identity: id } })
    }
    return out
  }
  const onlineCount = (roomId) => (online.value[roomId] || []).length

  return { membersOf, onlineCount }
}
