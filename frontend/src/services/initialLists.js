/**
 * 접속 직후 서버가 소켓으로 보내 주는 첫 목록 (backend/src/handlers/initialLists.ts).
 *
 * registered에 예고된 목록만 기다린다. r2Service.loadFiles와 textQueueService.list가 요청 전에 take로 확인하고,
 * 예고가 없거나(구버전 백엔드·큰 목록·폴링) 제때 오지 않으면 기존 REST로 받는다.
 *
 * 한 번만, 그리고 등록 직후에 시작된 조회만 쓴다. 나중에 시작한 조회가 쓰면 그 사이의 추가·삭제가 빠진 옛 목록이 화면을 덮는다.
 */

/** 예고된 목록을 기다리는 상한. 넘으면 REST로 받는다 */
export const INITIAL_LIST_TIMEOUT_MS = 3000

/** @type {Map<string, {promise: Promise<any>, resolve: Function, taken: boolean, timer: any}>} */
let pending = new Map()
let dropTimer = null
/** @type {() => string|undefined} 지금 보고 있는 범위 ('ip' | 'global' | 비공개 방) */
let scopeOf = () => undefined

const textsKey = (roomId) => `texts|${roomId}`
const filesKey = (roomId, limit) => `files|${roomId}|${limit}`

/** 지금 보고 있는 범위를 알려 줄 함수를 등록한다 (파일 목록은 보고 있는 방 하나만 받는다) */
export function setInitialListScope(fn) {
  scopeOf = typeof fn === 'function' ? fn : () => undefined
}

/** 소켓 auth에 싣는 요청 */
export function initialListRequest() {
  let scope
  try { scope = scopeOf() } catch { /* 범위를 모르면 텍스트만 */ }
  return scope === 'ip' || scope === 'global' ? { files: scope } : {}
}

function settle(key, value) {
  const entry = pending.get(key)
  if (!entry) return
  pending.delete(key)
  clearTimeout(entry.timer)
  entry.resolve(value)
}

function dropUntaken() {
  for (const [key, entry] of [...pending]) if (!entry.taken) settle(key, null)
}

/** 새로 등록될 때마다 예고를 받아 시작한다. 이전 연결에서 기다리던 것은 REST로 넘긴다 */
export function beginInitialLists(lists) {
  clearTimeout(dropTimer)
  for (const key of [...pending.keys()]) settle(key, null)
  const expect = (key) => {
    let resolve
    const promise = new Promise((r) => { resolve = r })
    pending.set(key, { promise, resolve, taken: false, timer: null })
  }
  for (const roomId of Array.isArray(lists?.texts) ? lists.texts : []) expect(textsKey(roomId))
  if (lists?.files?.roomId) expect(filesKey(lists.files.roomId, lists.files.limit))
  // 등록 처리와 같은 흐름에서 가져가지 않은 목록은 버린다
  if (pending.size > 0) dropTimer = setTimeout(dropUntaken, 0)
}

/** 'initial-lists' 한 건 */
export function receiveInitialLists(payload) {
  dropUntaken()
  for (const [roomId, texts] of Object.entries(payload?.texts || {})) {
    settle(textsKey(roomId), Array.isArray(texts) ? texts : null)
  }
  const files = payload?.files
  if (files?.roomId) {
    for (const key of [...pending.keys()]) {
      if (key.startsWith(`files|${files.roomId}|`)) settle(key, Array.isArray(files.body?.files) ? files.body : null)
    }
  }
}

function take(key) {
  const entry = pending.get(key)
  if (!entry || entry.taken) return null
  entry.taken = true
  entry.timer = setTimeout(() => settle(key, null), INITIAL_LIST_TIMEOUT_MS)
  return entry.promise
}

/** 예고된 텍스트 목록이면 Promise<Array|null>(null이면 REST로), 아니면 null */
export const takeInitialTexts = (roomId) => take(textsKey(roomId))
/** 예고된 파일 목록이면 Promise<{files, nextToken}|null>, 아니면 null */
export const takeInitialFiles = (roomId, limit) => take(filesKey(roomId, limit))
