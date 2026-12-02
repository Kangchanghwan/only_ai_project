/**
 * 폴더 공유, 받기 폴더 측정 도우미 (화면 변화 없음).
 * 폴더 이름, 파일 이름, 경로, 오류 메시지는 어떤 경우에도 보내지 않는다.
 * 숫자는 범주(bucket) 값만 쓰고, 모든 전송은 예외를 밖으로 내보내지 않는다.
 */

const ROOM_KINDS = new Set(['ip', 'global', 'private', 'group', 'other'])

/** 파일 수, 저장 수, 변경 수 */
export function countBucket(n) {
  const v = Number(n) || 0
  if (v <= 0) return '0'
  if (v === 1) return '1'
  if (v <= 5) return '2_5'
  if (v <= 20) return '6_20'
  if (v <= 100) return '21_100'
  if (v <= 500) return '101_500'
  return '500p'
}

const MB = 1024 * 1024

export function bytesBucket(bytes) {
  const v = Number(bytes) || 0
  if (v < 10 * MB) return 'lt10m'
  if (v < 100 * MB) return '10_100m'
  if (v < 1024 * MB) return '100m_1g'
  return 'gte1g'
}

export function durationBucket(ms) {
  const m = (Number(ms) || 0) / 60000
  if (m < 1) return 'lt1m'
  if (m < 10) return '1_10m'
  if (m < 60) return '10_60m'
  if (m < 180) return '1_3h'
  return '3hp'
}

/**
 * 범위 문자열 → 방 종류. ip, global 은 그대로, 그룹·1:1 방은 isGroup(scope) 가 true 면 group 아니면 private.
 * isGroup 을 주지 않으면 'prv:' 범위는 private 로 본다.
 */
export function roomKindOfScope(scope, isGroup) {
  try {
    if (scope === 'ip' || scope === 'global') return scope
    if (typeof scope === 'string' && scope.startsWith('prv:')) {
      let g = false
      try { g = !!(isGroup && isGroup(scope)) } catch { g = false }
      return g ? 'group' : 'private'
    }
  } catch { /* 무시 */ }
  return 'other'
}

export function safeRoomKind(kind) {
  return ROOM_KINDS.has(kind) ? kind : 'other'
}

/** 측정 전송: 실패해도 앱 흐름을 막지 않는다 */
export function safeTrack(track, name, params = {}) {
  try { track?.(name, params) } catch { /* 측정 실패는 무시 */ }
}

/** 받는 쪽 다운로드가 폴더 공유 파일인지: 'folder' | 'mixed' | null (폴더 파일이 하나도 없으면 null) */
export function viaOfFiles(files) {
  try {
    const list = Array.isArray(files) ? files.filter(Boolean) : []
    if (!list.length) return null
    const n = list.filter((f) => !!f.folder).length
    if (n === 0) return null
    return n === list.length ? 'folder' : 'mixed'
  } catch { return null }
}

/** viaOfFiles 결과가 있을 때만 via 를 붙인 새 params */
export function withVia(params, files) {
  const via = viaOfFiles(files)
  return via ? { ...params, via } : params
}

/** 받기 폴더 오류 → 짧은 코드. 메시지 내용은 보내지 않는다 */
export function receiveErrorCode(err) {
  try {
    const msg = err && typeof err.message === 'string' ? err.message : ''
    const code = err && typeof err.code === 'string' ? err.code : ''
    const name = err && typeof err.name === 'string' ? err.name : ''
    if (msg === 'NAME_EXHAUSTED') return 'name_exhausted'
    if (msg === 'DOWNLOAD_FAILED' || err instanceof TypeError || name === 'NetworkError') return 'network'
    if (name === 'OperationError' || /DECRYPT|BAD_KEY|AUTH/i.test(code) || /DECRYPT/i.test(msg)) return 'decrypt'
    if (['NotAllowedError', 'QuotaExceededError', 'NoModificationAllowedError', 'InvalidStateError', 'NotFoundError', 'TypeMismatchError', 'SecurityError'].includes(name)) return 'write'
  } catch { /* 무시 */ }
  return 'other'
}

/**
 * 폴더 공유 중 변경을 모아 10분에 한 번만 보내는 보고기.
 * add(n): 반영한 변경 수, fail(): 동기화 실패 1번. maybe(): 10분이 지났고 쌓인 게 있으면 전송. flush(): 끝낼 때 남은 것 전송.
 */
export function createSyncReporter({ track, now = () => Date.now(), intervalMs = 10 * 60 * 1000 } = {}) {
  let changes = 0
  let failed = false
  let last = now()
  const send = (extra = {}) => {
    safeTrack(track, 'folder_share_sync', { changes_bucket: countBucket(changes), result: failed ? 'fail' : 'ok', ...extra })
    changes = 0
    failed = false
    last = now()
  }
  return {
    add(n) { changes += Number(n) || 0 },
    fail() { failed = true },
    maybe() { if ((changes > 0 || failed) && now() - last >= intervalMs) send() },
    flush(extra) { if (changes > 0 || failed) send(extra) },
    pending() { return changes }
  }
}
