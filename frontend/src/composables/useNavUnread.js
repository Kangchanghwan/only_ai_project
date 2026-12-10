import { reactive } from 'vue'

/**
 * 모바일 하단 내비 배지용: 방(roomId)마다 "이 기기가 마지막으로 본 뒤 새로 온 텍스트·파일 수" (내가 보낸 것은 제외).
 * 이 기기의 sessionStorage에만 둔다.
 */
const KEY = 'cs_nav_unread_v1'
function load() {
  try {
    const o = JSON.parse(sessionStorage.getItem(KEY) || '{}')
    return o && typeof o === 'object' ? o : {}
  } catch { return {} }
}
export function useNavUnread() {
  const counts = reactive(load())
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ ...counts })) } catch { /* 저장 못 해도 화면은 그대로 */ } }
  return {
    counts,
    bump(roomId, n = 1) {
      if (!roomId || !(n > 0)) return
      counts[roomId] = Math.min(999, (counts[roomId] || 0) + n)
      save()
    },
    clear(roomId) {
      if (roomId && counts[roomId]) { delete counts[roomId]; save() }
    }
  }
}
