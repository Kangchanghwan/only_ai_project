import { useLockStore, MIN_LOCK_PASSWORD } from '../../stores/lock.js'

export { MIN_LOCK_PASSWORD }

/** 비밀번호 잠금 상태. 상태는 Pinia 저장소(stores/lock.js)에 있다 (이번 접속 동안 메모리에만, 표시만 sessionStorage). */
export function useLockState() {
  return useLockStore()
}
