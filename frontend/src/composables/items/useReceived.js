import { reactive } from 'vue'

/**
 * 내가 보낸 파일을 받은 기기들 ("받음" 표시). 이 화면의 메모리에만 있고 새로 고치면 사라진다.
 * 서버가 보낸 기기에게만 알려 주므로 다른 기기에서는 비어 있다.
 */
const MAX_FILES = 500
const received = reactive(new Map())
const NONE = Object.freeze([])

const keyOf = (roomId, name) => `${roomId}/${name}`
/** 같은 기기가 다시 연결하거나 두 번 받아도 한 대로 센다 */
const deviceKey = (d) => (d.identity ? `${d.identity.adj}:${d.identity.animal}:${d.identity.suffix ?? 0}` : d.socketId)

export function useReceived() {
  return {
    of: (file) => received.get(keyOf(file.roomId, file.name)) || NONE,
    add(payload) {
      const { roomId, fileNames, from } = payload || {}
      if (typeof roomId !== 'string' || !Array.isArray(fileNames) || !from || typeof from !== 'object') return
      for (const name of fileNames) {
        const key = keyOf(roomId, name)
        const list = received.get(key) || []
        if (list.some((d) => deviceKey(d) === deviceKey(from))) continue
        received.delete(key)
        received.set(key, [...list, from])
        if (received.size > MAX_FILES) received.delete(received.keys().next().value)
      }
    },
    /** 같은 이름으로 다시 올리면 새 파일이므로 처음부터 센다 */
    clear: (roomId, name) => { received.delete(keyOf(roomId, name)) },
    reset: () => received.clear()
  }
}
