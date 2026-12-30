import { reactive, ref, shallowReactive } from 'vue'
import { defineStore } from 'pinia'
import { deriveLock } from '../utils/lockCrypto.js'

/**
 * 비밀번호 잠금 상태 (이번 접속 동안 메모리에만 둔다. localStorage·URL에는 남기지 않는다).
 *
 * - 범위(ip/global)별 잠금: 켜져 있으면 그 범위로 보내는 파일은 모두 잠금 업로드로 간다.
 * - keyring: salt → { encKey, verifier }. 같은 비밀번호 묶음(salt)을 이번 접속에서 이미 풀었거나
 *   내가 설정했으면 다시 묻지 않는다.
 * - names: 잠긴 파일 id → 원래 이름. 내가 보낸 파일이거나 이번 접속에서 푼 파일만 안다.
 */

export const MIN_LOCK_PASSWORD = 4

export const useLockStore = defineStore('lock', () => {
  // Pinia 저장소 (여러 컴포넌트가 같은 상태를 본다)
  const scopes = reactive({ ip: null, global: null }) // 화면용: { salt } | null
  const busy = reactive({ ip: false, global: false })
  const secrets = { ip: null, global: null } // { salt, encKey, verifier, vh }
  const keyring = shallowReactive(new Map()) // 값(CryptoKey)은 감싸지 않고, 열쇠가 늘어나면 읽는 쪽이 다시 계산된다
  const names = reactive(new Map())
  const deleteKeys = shallowReactive(new Map()) // roomId::id → 삭제 키 (내가 올린 잠긴 파일만, 메모리에만)
  const salts = new Map() // roomId::id → salt. 파일마다 정해져 바뀌지 않는 공개 정보라 한 번만 묻는다
  const version = ref(0) // keyring 변경 알림용

  // 이 탭에서 잠금을 켰다가 새로고침으로 꺼진 범위 표시 (표시만 sessionStorage에 두고, 비밀번호·키는 절대 두지 않는다)
  const MARK = 'lock-was-on:'
  const SCOPE_KEYS = ['ip', 'global']
  function markGet(scope) {
    try { return sessionStorage.getItem(MARK + scope) === '1' } catch { return false }
  }
  function markSet(scope) {
    try { sessionStorage.setItem(MARK + scope, '1') } catch { /* 저장소를 못 쓰는 환경 */ }
  }
  function markRemove(scope) {
    try { sessionStorage.removeItem(MARK + scope) } catch { /* 저장소를 못 쓰는 환경 */ }
  }
  const lapsed = reactive({ ip: markGet('ip'), global: markGet('global') })
  // 표시는 한 번만 쓴다: 이번 로드에서 읽었으면 지운다. 그래서 잠금이 켜진 채 새로고침했을 때만 안내가 뜨고,
  // 안내를 본 뒤 다시 새로고침하거나 직접 끈 뒤 새로고침하면 뜨지 않는다
  for (const k of ['ip', 'global']) markRemove(k)
  // 칩의 비밀번호 입력창을 다른 곳(막대)에서 열어 달라는 신호
  const editRequest = reactive({ ip: 0, global: 0 })

  // 잠금 키를 만드는 중(busy)에 보내기가 들어오면 끝날 때까지 기다린다 (그 사이 평문으로 나가면 안 된다)
  const waiters = { ip: [], global: [] }
  /**
   * 키 만들기가 끝날 때까지 기다린다. 키 만들기 중이 아니면 바로 돌아온다.
   * @returns {Promise<boolean>} 기다린 뒤 이 범위의 잠금이 켜져 있으면 true (실패해 꺼져 있으면 false)
   */
  function whenLockReady(scope) {
    if (!busy[scope]) return Promise.resolve(!!scopes[scope])
    return new Promise((resolve) => { (waiters[scope] ||= []).push(() => resolve(!!scopes[scope])) })
  }

  const nameKey = (roomId, id) => `${roomId}::${id}`

  /** 비밀번호 잠금을 켠다 (PBKDF2 파생에 시간이 걸린다) */
  async function setLock(scope, password, opts) {
    if (!['ip', 'global'].includes(scope)) throw new Error('invalid scope')
    if (typeof password !== 'string' || password.length < MIN_LOCK_PASSWORD) {
      throw Object.assign(new Error('password too short'), { code: 'LOCK_PASSWORD_SHORT' })
    }
    busy[scope] = true
    try {
      const lock = await deriveLock(password, undefined, opts)
      secrets[scope] = lock
      keyring.set(lock.salt, { encKey: lock.encKey, verifier: lock.verifier })
      version.value++
      scopes[scope] = { salt: lock.salt }
      markSet(scope)
      lapsed[scope] = false
      return lock
    } finally {
      busy[scope] = false
      const list = waiters[scope] || []
      waiters[scope] = []
      for (const fn of list) fn()
    }
  }

  function clearLock(scope) {
    secrets[scope] = null
    scopes[scope] = null
    markRemove(scope)
    if (scope in lapsed) lapsed[scope] = false
  }

  /** 새로고침으로 꺼졌다는 안내를 닫는다 */
  function dismissLapsed(scope) {
    markRemove(scope)
    if (scope in lapsed) lapsed[scope] = false
  }

  /** 비밀번호 입력창 열기 요청 (LockChip이 지켜본다) */
  function requestEdit(scope) {
    if (scope in editRequest) editRequest[scope]++
  }

  /** 업로드에 쓸 잠금 (없으면 null) */
  const getLock = (scope) => secrets[scope] || null

  const isLocked = (scope) => !!scopes[scope]

  function rememberKey(salt, encKey, verifier) {
    keyring.set(salt, { encKey, verifier })
    version.value++
  }

  const keyFor = (salt) => keyring.get(salt) || null

  function rememberName(roomId, id, name) {
    if (roomId && id && name) names.set(nameKey(roomId, id), name)
  }

  function rememberSalt(roomId, id, salt) {
    if (roomId && id && salt) salts.set(nameKey(roomId, id), salt)
  }

  const saltFor = (roomId, id) => salts.get(nameKey(roomId, id)) || null

  const nameFor = (roomId, id) => names.get(nameKey(roomId, id)) || null

  function rememberDeleteKey(roomId, id, key) {
    if (roomId && id && key) deleteKeys.set(nameKey(roomId, id), key)
  }

  const deleteKeyFor = (roomId, id) => deleteKeys.get(nameKey(roomId, id)) || null

  /** 테스트용 초기화 */
  function resetLockState() {
    clearLock('ip')
    clearLock('global')
    for (const k of SCOPE_KEYS) { markRemove(k); lapsed[k] = false }
    keyring.clear()
    names.clear()
    salts.clear()
    deleteKeys.clear()
  }


  return {
    scopes, busy, version, setLock, whenLockReady, clearLock, getLock, isLocked, rememberKey, keyFor,
    rememberName, nameFor, rememberSalt, saltFor, rememberDeleteKey, deleteKeyFor, resetLockState, lapsed, dismissLapsed, editRequest, requestEdit
  }
})
