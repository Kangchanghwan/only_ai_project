import { useUnreadStore } from '../stores/unread'

/** 하단 내비 배지용 새 항목 수. 상태는 Pinia 저장소(stores/unread.js)에 있다. */
export function useNavUnread() {
  return useUnreadStore()
}
