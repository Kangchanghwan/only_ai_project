/**
 * @file useFolderShare.js
 * @description 폴더 공유 엔진 . 같은 네트워크(ip) 방에서 내 폴더를 방에 올려 두고,
 *   폴더가 바뀌면 바뀐 파일만 다시 올리거나 지운다. 이 탭이 열려 있는 동안만 동작한다.
 *
 *   상태: idle(없음) → scanning(폴더 훑는 중) → pending(공유 전 확인) → live ⇄ paused
 *         needsPermission(다시 연결 필요) · foreign(다른 네트워크에서 시작한 공유)
 *
 *   업로드·삭제·소켓 등은 모두 deps 로 받는다(App.vue 가 기존 함수를 넘긴다). 그래서 테스트에서 가짜로 바꿀 수 있다.
 *
 * deps:
 *   win                         브라우저 window (기본 window)
 *   idb                         createFolderIdb() 결과 (기본 실제 IndexedDB)
 *   getScope()                  지금 보고 있는 범위 ('ip' | 'global' | 'prv:...')
 *   getIpRoomId()               같은 네트워크 방 ID (모르면 null)
 *   upload(files, {roomId, folder, onResult})  기존 업로드 경로. folder(file) → {id, path, root}, onResult(file, result)
 *   deleteFile(roomId, fileName) 기존 삭제 경로 (DELETE + file-deleted 발행)
 *   listServerNames(roomId)     서버에 있는 파일 이름 Set
 *   register({roomId, folderId, root})  소켓 folder-register
 *   canStart()                  시작할 수 없는 이유 키(예: 잠금 켜짐) 또는 null
 *   getDailyRemaining()         오늘 남은 업로드 한도(바이트) 또는 null(모름)
 *   fetchFeatures()             백엔드 /health 의 features 배열 (실패하면 빈 배열). 'folder-share' 가 없으면 메뉴를 숨긴다
 *   track(name, params)         GA4 (파일명 같은 개인정보는 넣지 않는다)
 *   pick / scan / watch / genId 테스트용 교체 지점
 */
import { ref, computed } from 'vue'
import { diffFolder } from '../utils/folderDiff'
import {
  FOLDER_MAX_FILES,
  isFolderPickerSupported,
  pickDirectory,
  scanDirectory,
  watchDirectory
} from '../utils/folderSource'
import { createFolderIdb } from '../utils/folderIdb'

export const PRESIGN_BATCH = 50
export const VERIFY_MS = 10 * 60 * 1000
export const STABLE_MS = 1000
const MAX_RETRY = 3
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'

function defaultGenId() {
  const bytes = new Uint8Array(12)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => ID_CHARS[b % 64]).join('')
}

export function useFolderShare(deps = {}) {
  const win = deps.win || (typeof window !== 'undefined' ? window : undefined)
  const idb = deps.idb || createFolderIdb()
  const pick = deps.pick || (() => pickDirectory(win))
  const scan = deps.scan || scanDirectory
  const watch = deps.watch || ((handle, cb) => watchDirectory(handle, cb, { win }))
  const genId = deps.genId || defaultGenId
  const track = deps.track || (() => {})

  const supported = isFolderPickerSupported(win)
  /** 메뉴를 보여 줄지: 지원 브라우저 + 백엔드가 폴더 공유를 지원(/health features). 백엔드가 늦게 배포돼도 안전하게 숨는다 */
  const enabled = ref(false)
  const fetchFeatures = deps.fetchFeatures || (async () => {
    const base = import.meta.env?.VITE_API_URL || 'http://localhost:3001'
    const res = await fetch(`${base}/health`)
    const body = await res.json()
    return Array.isArray(body?.features) ? body.features : []
  })
  /** 백엔드 지원 확인이 끝나면 resolve (begin·restore 가 기다린다) */
  const ready = supported
    ? Promise.resolve().then(fetchFeatures).then((f) => { enabled.value = Array.isArray(f) && f.includes('folder-share') }).catch(() => { enabled.value = false })
    : Promise.resolve()

  const state = ref('idle')
  const pending = ref(null)
  const error = ref('')
  const folderId = ref('')
  const root = ref('')
  const roomId = ref('')
  const count = ref(0)
  const busy = ref(false)
  const uploadedCount = computed(() => count.value)

  let handle = null
  let entries = {} // 매니페스트: relPath → { size, lastModified, fileName }
  let pendingScan = null
  let stopWatch = null
  let verifyTimer = null
  let stableTimer = null
  /** 같은 브라우저의 여러 탭이 한 폴더를 동시에 올리지 않게 하는 Web Locks 잠금 (없는 브라우저는 그냥 통과) */
  let releaseLock = null
  function acquireLock(wait) {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null
    if (!locks?.request) return Promise.resolve(true)
    if (releaseLock) return Promise.resolve(true)
    return new Promise((resolve) => {
      locks.request('cs-folder-share', wait ? {} : { ifAvailable: true }, (lock) => {
        if (!lock) { resolve(false); return undefined }
        resolve(true)
        return new Promise((r) => { releaseLock = () => { releaseLock = null; r() } })
      }).catch(() => resolve(false))
    })
  }
  let ticking = false
  let rerun = false
  const lastSeen = new Map() // relPath → "size:lastModified" (직전 스캔)
  const failures = new Map() // relPath → { sig, n }

  const sigOf = (file) => `${file.size}:${file.lastModified}`
  const setError = (code) => { error.value = code; if (code) track('folder_share_error', { code }) }
  const syncCount = () => { count.value = Object.keys(entries).length }

  /** 이 방(ip)에서 쓸 수 있는 범위인지: 'ok' | 'global' | 'private' | 'off' */
  function scopeAvailability(scope) {
    if (!enabled.value) return 'off'
    if (scope === 'ip') return 'ok'
    if (scope === 'global') return 'global'
    return 'private'
  }

  async function persist() {
    if (!folderId.value) return
    await idb.save({ folderId: folderId.value, roomId: roomId.value, root: root.value, entries: { ...entries }, handle })
  }

  /** 파일 목록을 50개씩 올린다. 올라간 것은 매니페스트에 기록. 올라간 파일 수를 돌려준다 */
  async function uploadItems(items) {
    let ok = 0
    for (let i = 0; i < items.length; i += PRESIGN_BATCH) {
      const chunk = items.slice(i, i + PRESIGN_BATCH)
      const byFile = new Map()
      const files = chunk.map((it) => {
        byFile.set(it.file, it)
        return it.file
      })
      const infoOf = (file) => {
        const it = byFile.get(file)
        return { id: folderId.value, path: it.pathParts, root: root.value }
      }
      const done = []
      await deps.upload(files, {
        roomId: roomId.value,
        folder: infoOf,
        onResult: (file, result) => { done.push([file, result]) }
      })
      for (const [file, result] of done) {
        const it = byFile.get(file)
        if (!it || !result?.fileName) continue
        entries[it.relPath] = { size: file.size, lastModified: file.lastModified, fileName: result.fileName }
        failures.delete(it.relPath)
        ok += 1
      }
      // 올리지 못한 파일은 실패로 세어 같은 상태로 3번까지만 다시 시도한다
      for (const it of chunk) {
        if (done.some(([f]) => f === it.file)) continue
        const sig = sigOf(it.file)
        const prev = failures.get(it.relPath)
        failures.set(it.relPath, { sig, n: prev && prev.sig === sig ? prev.n + 1 : 1 })
      }
      syncCount()
      await persist()
    }
    return ok
  }

  async function deleteMany(names) {
    const queue = [...names]
    const worker = async () => {
      while (queue.length) {
        const name = queue.shift()
        try { await deps.deleteFile(roomId.value, name) } catch (e) { setError('DELETE_FAILED') }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()])
  }

  // ===== 시작 =====

  /** 메뉴에서 "폴더 공유"를 눌렀을 때: 폴더 선택 → 스캔 → 공유 전 확인(pending) */
  async function begin() {
    setError('')
    await ready
    if (!enabled.value) return false
    if (deps.getScope?.() !== 'ip') return false
    if (state.value !== 'idle') { setError('ALREADY'); return false }
    const rid = deps.getIpRoomId?.()
    if (!rid) { setError('NO_ROOM'); return false }
    const blocked = deps.canStart?.()
    if (blocked) { setError(blocked); return false }
    let picked
    try {
      picked = await pick()
    } catch (e) {
      setError('PICK_FAILED')
      return false
    }
    if (!picked) return false
    state.value = 'scanning'
    try {
      const result = await scan(picked)
      const recent = [...result.entries]
        .sort((a, b) => b.file.lastModified - a.file.lastModified)
        .slice(0, 3)
        .map((e) => ({ relPath: e.relPath, name: e.file.name, size: e.file.size, lastModified: e.file.lastModified }))
      const left = deps.getDailyRemaining?.()
      pendingScan = { handle: picked, result, roomId: rid }
      pending.value = {
        name: picked.name,
        count: result.entries.length,
        bytes: result.totalBytes,
        excluded: result.excluded,
        excludedNames: result.excludedNames,
        overLimit: result.overLimit,
        empty: result.entries.length === 0,
        recent,
        quotaLeft: typeof left === 'number' ? left : null,
        quotaExceeded: typeof left === 'number' && result.totalBytes > left
      }
      if (result.overLimit) setError('TOO_MANY')
      state.value = 'pending'
      return true
    } catch (e) {
      pendingScan = null
      state.value = 'idle'
      setError('SCAN_FAILED')
      return false
    }
  }

  function cancel() {
    pendingScan = null
    pending.value = null
    if (state.value === 'pending' || state.value === 'scanning') state.value = 'idle'
    if (error.value === 'TOO_MANY') error.value = ''
  }

  /** [공유 시작] */
  async function confirm() {
    if (state.value !== 'pending' || !pendingScan || pending.value?.overLimit || pending.value?.empty) return false
    if (!(await acquireLock(false))) { setError('ALREADY'); return false }
    const { handle: h, result, roomId: rid } = pendingScan
    handle = h
    roomId.value = rid
    root.value = h.name
    folderId.value = genId()
    entries = {}
    lastSeen.clear()
    failures.clear()
    syncCount()
    pendingScan = null
    pending.value = null
    state.value = 'live'
    await register()
    busy.value = true
    try {
      const ok = await uploadItems(result.entries)
      track('folder_share_start', { files: ok, bytes: result.totalBytes })
    } catch (e) {
      setError('UPLOAD_FAILED')
    } finally {
      busy.value = false
    }
    startWatching()
    return true
  }

  async function register() {
    try { await deps.register?.({ roomId: roomId.value, folderId: folderId.value, root: root.value }) } catch { /* 재연결 때 다시 보낸다 */ }
  }

  // ===== 감시와 변경 반영 =====

  function startWatching() {
    stopWatching()
    if (!handle) return
    stopWatch = watch(handle, () => tick())
    verifyTimer = setInterval(() => { verify() }, VERIFY_MS)
  }

  function stopWatching() {
    if (stopWatch) { try { stopWatch() } catch { /* ignore */ } stopWatch = null }
    if (verifyTimer) { clearInterval(verifyTimer); verifyTimer = null }
    if (stableTimer) { clearTimeout(stableTimer); stableTimer = null }
  }

  /** 스캔 → 비교 → 반영. 겹쳐 호출되면 끝난 뒤 한 번 더 */
  async function tick() {
    if (state.value !== 'live') return
    if (ticking) { rerun = true; return }
    ticking = true
    busy.value = true
    let waitForStable = false
    try {
      const result = await scan(handle)
      if (state.value !== 'live') return
      const { add, change, remove } = diffFolder(entries, result.entries)

      // 쓰는 중인 파일: 크기·수정 시각이 직전 스캔과 같아졌을 때만 올린다
      const stable = []
      for (const item of [...add, ...change]) {
        const sig = sigOf(item.file)
        const f = failures.get(item.relPath)
        if (f && f.sig === sig && f.n >= MAX_RETRY) continue
        if (lastSeen.get(item.relPath) === sig) stable.push(item)
        else waitForStable = true
      }
      lastSeen.clear()
      for (const item of result.entries) lastSeen.set(item.relPath, sigOf(item.file))

      if (stable.length) {
        const oldNames = stable.filter((it) => entries[it.relPath]).map((it) => ({ relPath: it.relPath, fileName: entries[it.relPath].fileName }))
        await uploadItems(stable)
        // 새 파일이 올라간 뒤 이전 버전을 지운다
        const stale = oldNames.filter((o) => entries[o.relPath] && entries[o.relPath].fileName !== o.fileName).map((o) => o.fileName)
        if (stale.length) await deleteMany(stale)
      }
      // 폴더가 한도를 넘어 일부만 읽었으면 지우지 않는다(안 읽은 파일을 사라진 것으로 오해하지 않게)
      if (remove.length && !result.overLimit) {
        await deleteMany(remove.map((r) => r.fileName))
        for (const r of remove) delete entries[r.relPath]
        syncCount()
        await persist()
      }
    } catch (e) {
      // 폴더 접근을 잃었으면(권한 취소, 폴더 삭제 등) 다시 연결을 요청한다
      if (e && (e.name === 'NotAllowedError' || e.name === 'NotFoundError' || e.name === 'SecurityError')) {
        stopWatching()
        state.value = 'needsPermission'
      } else {
        setError('SYNC_FAILED')
      }
    } finally {
      ticking = false
      busy.value = false
    }
    if (state.value !== 'live') return
    if (rerun) { rerun = false; tick(); return }
    if (waitForStable && !stableTimer) {
      stableTimer = setTimeout(() => { stableTimer = null; tick() }, STABLE_MS)
    }
  }

  /** 10분마다: 매니페스트에 있는데 서버에 없는 파일(수명 만료 등)을 다시 올린다 */
  async function verify() {
    if (state.value !== 'live' || !deps.listServerNames) return
    try {
      const names = await deps.listServerNames(roomId.value)
      let lost = 0
      for (const [rel, e] of Object.entries(entries)) {
        if (!names.has(e.fileName)) { delete entries[rel]; lost += 1 }
      }
      if (lost) {
        syncCount()
        // 지금 스캔에 다시 보이면 새 파일로 올라간다(이미 안정된 파일로 취급)
        lastSeen.clear()
        const result = await scan(handle)
        for (const item of result.entries) lastSeen.set(item.relPath, sigOf(item.file))
        await tick()
      }
    } catch { /* 다음 주기에 다시 */ }
  }

  // ===== 일시정지 · 중지 =====

  function pause() {
    if (state.value !== 'live') return
    stopWatching()
    state.value = 'paused'
  }

  async function resume() {
    if (state.value !== 'paused') return
    state.value = 'live'
    startWatching()
    await register()
    await tick()
  }

  /** 공유 중지: 감시 중단 + 매니페스트 삭제 + 올린 파일 모두 삭제 (확인은 부르는 쪽에서) */
  async function stop() {
    if (!folderId.value) return
    stopWatching()
    const names = Object.values(entries).map((e) => e.fileName)
    state.value = 'idle'
    busy.value = true
    try { await deleteMany(names) } finally { busy.value = false }
    await idb.clear()
    releaseLock?.()
    handle = null
    entries = {}
    lastSeen.clear()
    failures.clear()
    folderId.value = ''
    root.value = ''
    roomId.value = ''
    syncCount()
    track('folder_share_stop', { files: names.length })
  }

  // ===== 다시 열기 · 재연결 =====

  /** 페이지를 다시 열었을 때(ip 방 ID를 안 뒤): 저장된 공유가 있으면 이어 간다 */
  async function restore() {
    await ready
    if (!enabled.value || state.value !== 'idle') return
    const rec = await idb.load()
    if (!rec || !rec.folderId || !rec.handle) return
    const ipRoom = deps.getIpRoomId?.()
    if (!ipRoom) return
    folderId.value = rec.folderId
    root.value = rec.root
    roomId.value = rec.roomId
    entries = rec.entries || {}
    handle = rec.handle
    syncCount()
    if (rec.roomId !== ipRoom) {
      state.value = 'foreign'
      return
    }
    let perm = 'prompt'
    try { perm = await handle.queryPermission({ mode: 'read' }) } catch { /* 모르면 다시 연결로 */ }
    if (perm !== 'granted') { state.value = 'needsPermission'; return }
    if (await acquireLock(false)) { await goLive(); return }
    // 다른 탭이 이미 이 폴더를 공유 중: 그 탭이 닫히면 이어받는다 (그 사이 바뀐 기록은 IndexedDB에서 다시 읽음)
    state.value = 'otherTab'
    acquireLock(true).then(async () => {
      if (state.value !== 'otherTab') { releaseLock?.(); return }
      const fresh = await idb.load()
      if (!fresh || fresh.folderId !== folderId.value) { releaseLock?.(); state.value = 'idle'; folderId.value = ''; return }
      entries = fresh.entries || {}
      syncCount()
      await goLive()
    })
  }

  async function goLive() {
    state.value = 'live'
    await register()
    startWatching()
    await tick()
  }

  /** "다시 연결" 버튼 (사용자 클릭 안에서 불러야 한다) */
  async function reconnectPermission() {
    if (state.value !== 'needsPermission' || !handle) return false
    let perm = 'denied'
    try { perm = await handle.requestPermission({ mode: 'read' }) } catch { /* 거절 */ }
    if (perm !== 'granted') return false
    if (!(await acquireLock(false))) { state.value = 'otherTab'; return false }
    await goLive()
    return true
  }

  /** 다른 네트워크에서 시작한 공유의 기록 지우기 (올린 파일은 그 방에서 하루 뒤 사라진다) */
  async function discardForeign() {
    if (state.value !== 'foreign') return
    await idb.clear()
    handle = null
    entries = {}
    folderId.value = ''
    root.value = ''
    roomId.value = ''
    syncCount()
    state.value = 'idle'
  }

  /** 소켓 재연결: 공유자 등록을 다시 보낸다. 같은 네트워크 방이 아니게 되었으면 멈춘다 */
  async function onReconnected() {
    if (state.value !== 'live' && state.value !== 'paused') return
    const ipRoom = deps.getIpRoomId?.()
    if (ipRoom && ipRoom !== roomId.value) {
      stopWatching()
      state.value = 'foreign'
      return
    }
    await register()
  }

  /** 내 폴더인지 (FolderFrame 이 ⋯ 메뉴·경고 줄을 보일지 정할 때) */
  const isMine = (id) => !!id && id === folderId.value && state.value !== 'idle'

  return {
    // 상태
    enabled,
    ready,
    state,
    pending,
    error,
    folderId,
    root,
    count: uploadedCount,
    busy,
    // 동작
    scopeAvailability,
    begin,
    cancel,
    confirm,
    pause,
    resume,
    stop,
    restore,
    reconnectPermission,
    discardForeign,
    onReconnected,
    verify,
    tick,
    isMine,
    FOLDER_MAX_FILES
  }
}
