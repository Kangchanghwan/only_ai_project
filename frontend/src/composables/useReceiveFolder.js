/**
 * @file useReceiveFolder.js
 * @description 받기 폴더. 이 방의 파일 전부를 내 컴퓨터 폴더에 같은 구조로 내려받고,
 *   탭이 열려 있는 동안 새로 올라오거나 바뀐 파일을 자동으로 저장한다.
 *   탭을 나가거나 방을 바꾸거나 다른 탭에서 새로 시작하면(Web Locks steal) 끝난다. 기록은 저장하지 않는다.
 *   원본에서 지워진 파일은 내 폴더에서 지우지 않는다.
 *
 * deps:
 *   win                      브라우저 window
 *   isMobile                 모바일 여부 (true 면 버튼 숨김)
 *   getScope()               지금 범위 ('ip' | 'global' | 'prv:...')
 *   getRoomId()              지금 방 ID
 *   getFiles()               방 파일 목록 (각 파일 {name, url, size, created, roomId, locked, folder})
 *   pick()                   폴더 선택창 → FileSystemDirectoryHandle (취소하면 null)
 *   fetchBlob(url)           공개 파일 내려받기 → Blob
 *   prepareLocked(file)      잠긴 파일 준비 → {url,size,ctSize,dkRaw,np,name}. 열쇠가 없으면 code 'NEED_PASSWORD' 로 던진다
 *   decrypt(entry)           준비된 잠긴 파일 → 복호화된 Blob
 *   track(name, params)
 */
import { ref, computed, watch } from 'vue'
import { computeFingerprint } from '../utils/contentFingerprintCore.js'

export const RECEIVE_CONCURRENCY = 3
export const RECEIVE_MAX_TRY = 3

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g

/** 경로 한 칸을 안전하게: / \ 와 제어문자를 지우고, 비었거나 . .. 이면 _ */
export function sanitizeSegment(name) {
  const s = String(name ?? '').replace(CONTROL, '').replace(/[/\\]/g, '').trim()
  if (!s || s === '.' || s === '..' || /^\.+$/.test(s)) return '_'
  return s
}

/** 이름 충돌 시 '이름 (n).확장자' */
export function numberedName(name, n) {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return `${name} (${n})`
  return `${name.slice(0, dot)} (${n})${name.slice(dot)}`
}

export function useReceiveFolder(deps = {}) {
  const win = deps.win || (typeof window !== 'undefined' ? window : undefined)
  const track = deps.track || (() => {})
  const isMobile = deps.isMobile ?? false
  const supported = !!win && typeof win.showDirectoryPicker === 'function'

  const state = ref('idle') // idle | running
  const total = ref(0)
  const done = ref(0)
  const skipped = ref(0)
  const failed = ref(0)

  const available = computed(() => supported && !isMobile && !!deps.getScope && deps.getScope() !== 'global' && !!deps.getRoomId?.())

  let root = null
  let roomId = ''
  let scope = ''
  let epoch = 0
  let stopWatch = null
  let releaseLock = null
  const seen = new Map() // 파일 키 → 마지막으로 처리한 sig
  const written = new Map() // 파일 키 → 이번 세션에 쓴 경로 ('a/b/c.txt')
  const usedPaths = new Set()
  const counted = new Set()
  const queue = []
  let running = 0

  const keyOf = (f) => `${f.roomId}\u0000${f.name}`
  const sigOf = (f) => `${f.size}:${f.created}`

  function acquireLock() {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null
    if (!locks?.request) return Promise.resolve(true)
    return new Promise((resolve) => {
      let held = false
      locks.request('cs-receive-folder', { steal: true }, () => {
        held = true
        resolve(true)
        return new Promise((r) => { releaseLock = () => { releaseLock = null; r() } })
      }).catch(() => {
        if (!held) { resolve(false); return }
        releaseLock = null
        stop()
      })
    })
  }

  function stop() {
    if (state.value === 'idle' && !root) return
    epoch++
    root = null
    queue.length = 0
    stopWatch?.(); stopWatch = null
    win?.removeEventListener?.('pagehide', stop)
    releaseLock?.()
    state.value = 'idle'
  }

  async function dirOf(parts) {
    let dir = root
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true })
    return dir
  }

  async function exists(dir, name) {
    try { await dir.getFileHandle(name); return true } catch (e) {
      if (e?.name === 'NotFoundError') return false
      throw e
    }
  }

  /** dir 안 name 파일이 blob 과 내용까지 같은지 (읽을 수 없으면 false) */
  async function sameFileExists(dir, name, blob) {
    try {
      const existing = await (await dir.getFileHandle(name)).getFile()
      if (existing.size !== blob.size) return false
      return (await computeFingerprint(existing)) === (await computeFingerprint(blob))
    } catch { return false }
  }

  async function chooseName(dir, dirParts, name, key) {
    const prev = written.get(key)
    const base = [...dirParts, name].join('/')
    if (prev && prev === base) return name // 내가 쓴 파일: 덮어쓰기
    for (let n = 0; n < 1000; n++) {
      const cand = n === 0 ? name : numberedName(name, n)
      const path = [...dirParts, cand].join('/')
      if (usedPaths.has(path) && written.get(key) !== path) continue
      if (written.get(key) === path) return cand
      if (!(await exists(dir, cand))) return cand
    }
    throw new Error('NAME_EXHAUSTED')
  }

  async function receiveOne(f, myEpoch) {
    const key = keyOf(f)
    let blob
    let name = f.name
    if (f.locked) {
      const entry = await deps.prepareLocked(f)
      name = entry.name
      blob = await deps.decrypt(entry)
    } else {
      blob = await deps.fetchBlob(f.url)
    }
    if (myEpoch !== epoch) return
    const parts = Array.isArray(f.folder?.path) ? f.folder.path.map(sanitizeSegment) : []
    const safeName = sanitizeSegment(name)
    const dir = await dirOf(parts)
    // 같은 이름에 내용이 똑같은 파일이 이미 있으면(내 폴더를 공유하면서 받는 경우 등) 복사본 "(1)" 을 만들지 않는다
    if (await sameFileExists(dir, safeName, blob)) {
      const same = [...parts, safeName].join('/')
      written.set(key, same)
      usedPaths.add(same)
      return
    }
    const finalName = await chooseName(dir, parts, safeName, key)
    if (myEpoch !== epoch) return
    const handle = await dir.getFileHandle(finalName, { create: true })
    const w = await handle.createWritable()
    try {
      await w.write(blob)
    } catch (e) {
      try { await w.abort?.() } catch { /* ignore */ }
      throw e
    }
    if (myEpoch !== epoch) { try { await w.abort?.() } catch { /* ignore */ } return }
    await w.close()
    const path = [...parts, finalName].join('/')
    written.set(key, path)
    usedPaths.add(path)
  }

  async function run(f, myEpoch) {
    for (let i = 0; i < RECEIVE_MAX_TRY; i++) {
      if (myEpoch !== epoch) return
      try {
        await receiveOne(f, myEpoch)
        if (myEpoch === epoch) done.value++
        return
      } catch (e) {
        if (myEpoch !== epoch) return
        if (e?.code === 'NEED_PASSWORD') { skipped.value++; return }
      }
    }
    if (myEpoch === epoch) { failed.value++; track('receive_folder_error', {}) }
  }

  function pump() {
    const myEpoch = epoch
    while (running < RECEIVE_CONCURRENCY && queue.length) {
      const f = queue.shift()
      running++
      run(f, myEpoch).finally(() => { running--; pump() })
    }
  }

  /** 목록을 훑어 새 파일·바뀐 파일을 큐에 넣는다 (목록에서 사라진 파일은 건드리지 않는다) */
  function sync() {
    if (!root) return
    for (const f of deps.getFiles() || []) {
      if (f.roomId !== roomId) continue
      const key = keyOf(f)
      const sig = sigOf(f)
      if (seen.get(key) === sig) continue
      seen.set(key, sig)
      if (!counted.has(key)) { counted.add(key); total.value++ }
      queue.push(f)
    }
    pump()
  }

  async function start() {
    if (!available.value || !deps.pick) return false
    let handle
    try { handle = await deps.pick() } catch { return false }
    if (!handle) return false
    stop()
    if (!(await acquireLock())) return false
    epoch++
    root = handle
    roomId = deps.getRoomId()
    scope = deps.getScope()
    total.value = 0; done.value = 0; skipped.value = 0; failed.value = 0
    seen.clear(); counted.clear(); written.clear(); usedPaths.clear(); queue.length = 0
    state.value = 'running'
    win?.addEventListener?.('pagehide', stop)
    stopWatch = watch(
      () => [deps.getScope(), deps.getRoomId(), (deps.getFiles() || []).map((f) => `${keyOf(f)}|${sigOf(f)}`).join('\n')],
      ([s, r]) => {
        if (s !== scope || r !== roomId) { stop(); return }
        sync()
      },
      { flush: 'sync' }
    )
    track('receive_folder_start', {})
    sync()
    return true
  }

  return { state, total, done, skipped, failed, available, start, stop, sync }
}
