import { useSessionStorage } from '@vueuse/core'

/**
 * 모바일 하단 내비 배지용: 방(roomId)마다 "이 기기가 마지막으로 본 뒤 새로 온 텍스트·파일 수" (내가 보낸 것은 제외).
 * 이 기기의 sessionStorage에만 둔다 (키 'cs_nav_unread_v1', JSON 객체 { [roomId]: 수 }).
 */
const KEY = 'cs_nav_unread_v1'
export function useNavUnread() {
  // flush 'sync': 바꾸는 즉시 저장해 예전 구현과 같게 둔다
  const state = useSessionStorage(KEY, {}, { flush: 'sync', writeDefaults: false, listenToStorageChanges: false, onError: () => {} })
  const counts = state
  return {
    get counts() { return counts.value },
    bump(roomId, n = 1) {
      if (!roomId || !(n > 0)) return
      counts.value = { ...counts.value, [roomId]: Math.min(999, (counts.value[roomId] || 0) + n) }
    },
    clear(roomId) {
      if (roomId && counts.value[roomId]) { const { [roomId]: _drop, ...rest } = counts.value; counts.value = rest }
    }
  }
}
