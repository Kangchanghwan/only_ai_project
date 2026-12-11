import { ref, watch, getCurrentScope, onScopeDispose } from 'vue'
import { usePrivateRooms } from './usePrivateRooms.js'

const STORAGE_KEY = 'share-scope'
const VALID = ['ip', 'global']
const DEFAULT_SCOPE = 'ip'
const PRV_PREFIX = 'prv:'
// 마지막으로 보던 방(비공개 방 id). 새로고침해도 그 방에 머무르게 한다. 방이 이미 없으면 무시한다
const PRV_KEY = 'share-scope-prv'
const savedPrv = () => { try { return localStorage.getItem(PRV_KEY) } catch { return null } }
const savePrv = (id) => { try { if (id) localStorage.setItem(PRV_KEY, id); else localStorage.removeItem(PRV_KEY) } catch { /* 저장소를 못 쓰는 환경 */ } }

/** 'prv:<roomId>' 형식인가 */
export const isPrivateScope = (s) => typeof s === 'string' && s.startsWith(PRV_PREFIX) && s.length > PRV_PREFIX.length
/** 스코프 → 비공개 roomId (아니면 null) */
export const privateRoomIdOfScope = (s) => (isPrivateScope(s) ? s.slice(PRV_PREFIX.length) : null)
/** 비공개 roomId → 스코프 */
export const scopeForPrivateRoom = (roomId) => PRV_PREFIX + roomId

/**
 * @composable useShareScope
 * @description 업로드 공유 대상 상태. 스코프는 'ip' | 'global' | 'prv:<roomId>'.
 *              'ip'/'global'만 localStorage에 기억하고, 비공개 방 스코프는 그 방이 있는 동안만 유효하다.
 * @param {{isValid?: (roomId: string) => boolean}} [opts] 비공개 방 존재 확인(기본: usePrivateRooms().has)
 */
export function useShareScope(opts = {}) {
  const isRoomAlive = opts.isValid || usePrivateRooms().has
  const valid = (s) => VALID.includes(s) || (isPrivateScope(s) && isRoomAlive(privateRoomIdOfScope(s)))
  const stored = () => {
    const v = localStorage.getItem(STORAGE_KEY)
    return VALID.includes(v) ? v : DEFAULT_SCOPE
  }

  const scope = ref(stored())
  let userChose = false
  // 새로고침 뒤 복원: 저장된 방이 아직 있으면(방 목록이 늦게 올라와도 한 번) 그 방으로 돌아간다. 사용자가 이미 고른 뒤엔 건드리지 않는다
  const savedId = savedPrv()
  const restore = () => {
    if (userChose || !savedId || isPrivateScope(scope.value)) return true
    if (!isRoomAlive(savedId)) return false
    scope.value = scopeForPrivateRoom(savedId)
    return true
  }
  const restored = restore()
  const stopRestore = !restored && getCurrentScope()
    ? watch(() => isRoomAlive(savedId), (alive) => { if (alive && restore()) stopRestore?.() }, { flush: 'sync' })
    : null
  // remember:false로 정한 ip/global 스코프(이번 방문 한정). 저장값은 그대로 두므로 새로고침하면 기억된 스코프로 돌아간다
  let sessionOnly = null

  function setScope(next, { remember = true } = {}) {
    if (!valid(next)) return
    userChose = true
    scope.value = next
    savePrv(isPrivateScope(next) ? privateRoomIdOfScope(next) : null)
    if (!VALID.includes(next)) return
    if (remember) {
      sessionOnly = null
      localStorage.setItem(STORAGE_KEY, next)
    } else {
      sessionOnly = next
    }
  }

  /** 현재 스코프를 즉시 읽는다(업로드 시점의 최신값 보장). 사라진 비공개 방이면 저장된 ip/global로 돌아간다. */
  function getScope() {
    if (isPrivateScope(scope.value)) return valid(scope.value) ? scope.value : stored()
    if (sessionOnly && scope.value === sessionOnly) return sessionOnly
    return stored()
  }

  // 선택한 비공개 방이 사라지면 저장된 스코프로 복귀
  const stop = watch(
    () => isPrivateScope(scope.value) && !isRoomAlive(privateRoomIdOfScope(scope.value)),
    (gone) => { if (gone) { sessionOnly = null; scope.value = stored() } },
    { flush: 'sync' }
  )
  if (getCurrentScope()) onScopeDispose(() => { stop(); stopRestore?.() })

  return { scope, setScope, getScope }
}
