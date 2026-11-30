/**
 * @file folderSource.js
 * @description 폴더 공유의 브라우저 쪽 입구: 폴더 선택, 재귀 스캔, 자동 제외 규칙, 변경 감시.
 *   브라우저 API(window)는 인자로 받아 테스트에서 가짜로 바꿀 수 있다.
 */

/** 폴더 하나에서 공유할 수 있는 파일 수 */
export const FOLDER_MAX_FILES = 1000
/** 경로 깊이 상한(루트 이름 포함). 백엔드 검증(MAX_PATH_DEPTH)과 같다 */
export const FOLDER_MAX_DEPTH = 8
/** 경로 한 칸의 길이 상한. 백엔드 검증과 같다 */
export const FOLDER_MAX_SEGMENT = 100
export const FOLDER_POLL_MS = 3000
export const FOLDER_DEBOUNCE_MS = 500

const EXCLUDED_NAME = [/^~\$/, /\.(tmp|part|crdownload|key|pem)$/i, /^thumbs\.db$/i, /^desktop\.ini$/i]

/** 이름만 보고 자동 제외할 파일/폴더인지 */
export function isExcludedName(name) {
  if (typeof name !== 'string' || !name) return true
  if (name.startsWith('.')) return true // .env*, .git, .DS_Store 등
  return EXCLUDED_NAME.some((re) => re.test(name))
}

// eslint-disable-next-line no-control-regex
const BAD_SEGMENT = /[\/\\\u0000-\u001f\u007f]/
function badSegment(name) {
  const t = String(name).trim()
  return !t || t.length > FOLDER_MAX_SEGMENT || BAD_SEGMENT.test(name) || t === '.' || t === '..'
}

/** 이 브라우저가 폴더 공유를 쓸 수 있는지 (데스크톱 Chromium 계열의 showDirectoryPicker) */
export function isFolderPickerSupported(win = typeof window !== 'undefined' ? window : undefined) {
  return !!win && typeof win.showDirectoryPicker === 'function'
}

/** 실험 플래그: localStorage cs_folder=1 또는 ?folder=1 (쿼리로 켜면 localStorage에 저장) */
export function isFolderFlagOn(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win) return false
  try {
    const q = new URLSearchParams(win.location?.search || '')
    if (q.get('folder') === '1') {
      try { win.localStorage?.setItem('cs_folder', '1') } catch { /* 저장 못 해도 이번 방문은 켠다 */ }
      return true
    }
    return win.localStorage?.getItem('cs_folder') === '1'
  } catch {
    return false
  }
}

/** 폴더 선택창. 취소하면 null */
export async function pickDirectory(win = window) {
  try {
    return await win.showDirectoryPicker({ mode: 'read' })
  } catch (err) {
    if (err && err.name === 'AbortError') return null
    throw err
  }
}

/**
 * 폴더를 재귀로 훑는다.
 * @param {FileSystemDirectoryHandle} dirHandle
 * @param {{maxFiles?: number}} [opts]
 * @returns {Promise<{entries: Array<{relPath:string, pathParts:string[], file:File}>, excluded:number, excludedNames:string[], overLimit:boolean, totalBytes:number}>}
 *   entries 는 자동 제외·깊이 초과를 뺀 공유 대상. 파일이 maxFiles 를 넘으면 거기서 멈추고 overLimit
 */
export async function scanDirectory(dirHandle, opts = {}) {
  const maxFiles = opts.maxFiles ?? FOLDER_MAX_FILES
  const entries = []
  const excludedNames = []
  let excluded = 0
  let totalBytes = 0
  let overLimit = false
  const skip = (name) => {
    excluded += 1
    if (excludedNames.length < 3 && !excludedNames.includes(name)) excludedNames.push(name)
  }

  async function walk(handle, pathParts) {
    for await (const child of handle.values()) {
      if (overLimit) return
      if (child.kind === 'directory') {
        if (isExcludedName(child.name) || badSegment(child.name)) { skip(child.name); continue }
        if (pathParts.length + 1 > FOLDER_MAX_DEPTH) { skip(child.name); continue } // 이 아래 파일은 모두 깊이 초과
        await walk(child, [...pathParts, child.name])
      } else if (child.kind === 'file') {
        if (isExcludedName(child.name)) { skip(child.name); continue }
        let file
        try { file = await child.getFile() } catch { skip(child.name); continue } // 읽는 중 사라졌거나 권한 없음
        if (!file || file.size === 0) { skip(child.name); continue }
        if (entries.length >= maxFiles) { overLimit = true; return }
        entries.push({ relPath: [...pathParts.slice(1), child.name].join('/'), pathParts, file })
        totalBytes += file.size
      }
    }
  }

  if (badSegment(dirHandle.name)) throw Object.assign(new Error('bad root name'), { code: 'BAD_ROOT' })
  await walk(dirHandle, [dirHandle.name])
  return { entries, excluded, excludedNames, overLimit, totalBytes }
}

/**
 * 변경 감시. FileSystemObserver 가 있으면 쓰고(500ms 디바운스), 없거나 실패하면 3초마다 onChange.
 * @param {FileSystemDirectoryHandle} dirHandle
 * @param {() => void} onChange - 스캔-비교를 시작하라는 신호
 * @returns {() => void} 감시 중단 함수
 */
export function watchDirectory(dirHandle, onChange, opts = {}) {
  const win = opts.win || (typeof window !== 'undefined' ? window : {})
  const pollMs = opts.pollMs ?? FOLDER_POLL_MS
  const debounceMs = opts.debounceMs ?? FOLDER_DEBOUNCE_MS
  let stopped = false
  let timer = null
  let poll = null
  let observer = null

  const startPolling = () => {
    if (stopped || poll) return
    poll = setInterval(() => { if (!stopped) onChange() }, pollMs)
  }
  const bump = () => {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(() => { if (!stopped) onChange() }, debounceMs)
  }

  const Observer = win.FileSystemObserver
  if (typeof Observer === 'function') {
    try {
      observer = new Observer(bump)
      Promise.resolve(observer.observe(dirHandle, { recursive: true })).catch(() => {
        try { observer?.disconnect?.() } catch { /* ignore */ }
        observer = null
        startPolling()
      })
    } catch {
      observer = null
      startPolling()
    }
  } else {
    startPolling()
  }

  return () => {
    stopped = true
    clearTimeout(timer)
    if (poll) clearInterval(poll)
    try { observer?.disconnect?.() } catch { /* ignore */ }
  }
}
