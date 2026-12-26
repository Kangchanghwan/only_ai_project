/**
 * 방 파일 수정 기능 측정 (화면 변화 없음).
 * 파일 이름, 사용자가 입력한 이름, OCR 글, 오류 메시지는 어떤 경우에도 보내지 않는다.
 * 확장자는 uploadMeta.extOf 의 허용 목록 값만, 크기는 범주 값만, 오류는 짧은 코드만 보낸다.
 * 모든 호출은 예외를 밖으로 내보내지 않는다 (측정이 수정 화면을 막지 않는다).
 */
import { trackEvent } from './analytics'
import { extOf, sizeBucket } from './uploadMeta'

const KINDS = new Set(['hwp', 'office', 'text', 'photo', 'video', 'sign'])
const ROOM_KINDS = new Set(['global', 'ip', 'private', 'group'])
const STAGES = new Set(['too_large', 'fetch', 'load', 'open', 'export', 'upload', 'lock', 'engine', 'share_text'])
const TRIGGERS = new Set(['name', 'sign_button', 'empty_state', 'link']) // empty_state·link: 방에 올리지 않은 이 기기의 파일
const CODE_OK = /^[A-Za-z0-9_.:-]+$/

/** 확장자(점 없이) → 허용 목록 값 | none | other */
export function safeExt(ext) {
  return extOf(`f.${String(ext ?? '').replace(/^\./, '')}`)
}

/** 오류 → 짧은 코드. 메시지는 쓰지 않고, 코드가 없거나 이상하면 unknown */
export function codeOf(err, fallback = 'unknown') {
  try {
    const c = err && typeof err === 'object' ? err.code : null
    if (typeof c === 'string' && CODE_OK.test(c)) return c.slice(0, 40)
  } catch { /* 무시 */ }
  return fallback
}

export function loadMsBucket(ms) {
  const n = Number(ms) || 0
  if (n < 2000) return '<2s'
  if (n < 5000) return '2-5s'
  if (n < 15000) return '5-15s'
  if (n < 60000) return '15-60s'
  return '60s+'
}

export function editSecBucket(ms) {
  const sec = (Number(ms) || 0) / 1000
  if (sec < 30) return '<30s'
  if (sec < 120) return '30s-2m'
  if (sec < 600) return '2-10m'
  return '10m+'
}

/**
 * 수정 시트 한 번(열기부터 닫기까지)의 측정기.
 * @param {{ kind, fileName?, size?, locked?, roomKind?, trigger?, track?, now? }} o
 *   fileName 은 확장자를 뽑는 데만 쓰고 어디에도 보내지 않는다.
 */
export function createEditMetrics({ kind, fileName = '', size = 0, locked = false, roomKind = 'other', trigger = 'menu', track = trackEvent, now = () => Date.now() } = {}) {
  const k = KINDS.has(kind) ? kind : 'other'
  const ext = extOf(fileName)
  const t0 = now()
  let readyAt = null
  let changed = false
  let closed = false
  let saved = false
  const send = (name, params) => { try { track(name, params) } catch { /* 측정 실패는 무시 */ } }
  const safe = (fn) => (...a) => { try { return fn(...a) } catch { return undefined } }

  return {
    open: safe(() => send('edit_open', {
      kind: k,
      ext,
      size_bucket: sizeBucket(size),
      locked: locked ? 'yes' : 'no',
      room_kind: ROOM_KINDS.has(roomKind) ? roomKind : 'other',
      trigger: TRIGGERS.has(trigger) ? trigger : 'menu',
    })),
    ready: safe(() => {
      if (readyAt != null) return
      readyAt = now()
      send('edit_ready', { kind: k, ext, load_ms_bucket: loadMsBucket(readyAt - t0) })
    }),
    /** 편집기에서 처음 내용이 바뀐 때 한 번 (준비가 끝난 뒤의 변경만) */
    change: safe(() => {
      if (changed || readyAt == null) return
      changed = true
      send('edit_first_change', { kind: k })
    }),
    save: safe((method, how, extChanged) => {
      saved = true
      send('edit_save', {
        kind: k,
        method,
        trigger: how === 'shortcut' ? 'shortcut' : 'menu',
        edit_sec_bucket: editSecBucket(now() - (readyAt ?? t0)),
        ext_changed: extChanged ? 'yes' : 'no',
      })
    }),
    /** 내려받기로 변환·저장한 경우 (방에는 올리지 않았지만 변경은 저장된 것으로 본다) */
    exported: safe((fromExt, toExt) => {
      saved = true
      send('edit_export', { kind: k, from_ext: safeExt(fromExt), to_ext: safeExt(toExt) })
    }),
    fail: safe((stage, code) => {
      send('edit_fail', {
        kind: k,
        stage: STAGES.has(stage) ? stage : 'engine',
        code: String(code || 'unknown').slice(0, 40),
      })
    }),
    /** 닫을 때 한 번. 바뀐 채로 닫으면 discarded, 저장했고 안 바뀌었으면 saved */
    /** loading: 편집기가 다 열리기 전에 닫은 경우. 오류로 세지 않되, 느려서 닫았는지 알 수 있게 기다린 시간을 남긴다 */
    close: safe((dirty, loading = false) => {
      if (closed) return
      closed = true
      if (loading) send('edit_close', { kind: k, outcome: 'closed_loading', load_ms_bucket: loadMsBucket(now() - t0) })
      else send('edit_close', { kind: k, outcome: dirty ? 'discarded' : saved ? 'saved' : 'no_change' })
    }),
  }
}
