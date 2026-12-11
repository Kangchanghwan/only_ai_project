import { computed } from 'vue'
import { defineStore } from 'pinia'
import { useSessionStorage } from '@vueuse/core'

/**
 * 새 항목 수의 단일 원천: 방(roomId)마다 "이 기기가 마지막으로 본 뒤 새로 온 텍스트·파일 수" (내가 보낸 것은 세지 않는다).
 * 이 기기의 sessionStorage 에만 둔다 (키 'cs_nav_unread_v1', JSON 객체 { [roomId]: 수 }) — 형식은 예전 그대로.
 * 세는 쪽은 services/socketBridge.js 한 곳, 읽는 쪽은 하단 내비 배지(MobileShell)다.
 */
const KEY = 'cs_nav_unread_v1'
const CAP = 999

/** 소켓 메시지가 세어야 할 새 항목 수 (텍스트 1, 파일은 files.length). 내가 보낸 것·다른 종류는 0 */
export function arrivalCount(message, mySocketId) {
  if (!message || (message.type !== 'text-shared' && message.type !== 'file-uploaded')) return 0
  if (message.sender?.socketId && message.sender.socketId === mySocketId) return 0
  return message.type === 'file-uploaded' && Array.isArray(message.files) ? message.files.length || 1 : 1
}

export const useUnreadStore = defineStore('unread', () => {
  // flush 'sync': 바꾸는 즉시 저장해 예전 구현과 같게 둔다
  const counts = useSessionStorage(KEY, {}, { flush: 'sync', writeDefaults: false, listenToStorageChanges: false, onError: () => {} })
  const total = computed(() => Object.values(counts.value).reduce((a, n) => a + (n > 0 ? n : 0), 0))

  function bump(roomId, n = 1) {
    if (!roomId || !(n > 0)) return
    counts.value = { ...counts.value, [roomId]: Math.min(CAP, (counts.value[roomId] || 0) + n) }
  }
  function clear(roomId) {
    if (roomId && counts.value[roomId]) {
      const { [roomId]: _drop, ...rest } = counts.value
      counts.value = rest
    }
  }
  const countFor = (roomId) => counts.value[roomId] || 0
  /** roomId 가 아닌 다른 방에 새 항목이 있는가 */
  const hasOthers = (roomId) => Object.entries(counts.value).some(([id, n]) => id !== roomId && n > 0)

  return { counts, total, bump, clear, countFor, hasOthers }
})
