/**
 * @file useFolderShare.js
 * @description 폴더 공유 엔진 . 같은 네트워크(ip) 방에서 내 폴더를 방에 올려 두고,
 *   폴더가 바뀌면 바뀐 파일만 다시 올리거나 지운다. 이 탭이 열려 있는 동안만 동작한다.
 *
 *   상태: idle(없음) → scanning(폴더 훑는 중) → pending(공유 전 확인) → live
 *   공유는 탭을 나가거나, 다른 폴더를 공유하거나(같은 브라우저의 다른 탭 포함), 네트워크가 바뀌면 끝난다.
 *   일시정지·공유 중지 버튼은 없다. 끝난 공유의 이미 올라간 파일은 방에 남는다.
 *
 *   업로드·삭제·소켓 등은 모두 deps 로 받는다(App.vue 가 기존 함수를 넘긴다). 그래서 테스트에서 가짜로 바꿀 수 있다.
 *
 * deps:
 *   win                         브라우저 window (기본 window)
 *   idb                         createFolderIdb() 결과 (기본 실제 IndexedDB)
 *   getScope()                  지금 보고 있는 범위 ('ip' | 'global' | 'prv:...')
 *   getRoomId(scope)            그 범위의 방 ID (ip, 그룹·1:1 방 모두). 없으면 getIpRoomId() 로 ip 방만 찾는다
 *   getIpRoomId()               같은 네트워크 방 ID (모르면 null)
 *   isJoined(roomId)            소켓 재연결 뒤에도 그 방에 들어 있는지 (그룹·1:1 방. false 면 공유를 끝낸다)
 *   encryptRoot({roomId, root}) 그룹·1:1 방에서 루트 이름을 방 열쇠로 잠근 문자열(er). 서버에는 평문 이름을 보내지 않는다
 *   upload(files, {roomId, folder, onResult})  기존 업로드 경로. folder(file) → {id, path, root}, onResult(file, result)
 *   deleteFile(roomId, fileName) 기존 삭제 경로 (DELETE + file-deleted 발행)
 *   listServerNames(roomId)     서버에 있는 파일 이름 Set
 *   register({roomId, folderId, root})  소켓 folder-register (그룹·1:1 방은 {roomId, folderId, er})
 *   canStart()                  시작할 수 없는 이유 키(예: 잠금 켜짐) 또는 null
 *   getDailyRemaining()         오늘 남은 업로드 한도(바이트) 또는 null(모름)
 *   fetchFeatures()             백엔드 /health 의 features 배열 (실패하면 빈 배열). 'folder-share' 가 없으면 메뉴를 숨긴다
 *   contentHash(file, {scope, roomId})  내용 지문 h (64 hex) 또는 null. 계산 실패·global 이면 null → 거르지 않고 올린다
 *   roomHashes(roomId)          방의 현재 파일 지문 Map<h, Array<{fileName, folderId|null}>>. 같은 h 가 다른 출처에 있으면 올리지 않는다
 *   track(name, params)         GA4 (파일명 같은 개인정보는 넣지 않는다)
 *   roomKindOf(scope)           측정용 방 종류 ('ip'|'global'|'private'|'group'|'other'). 없으면 범위 문자열로 짐작한다
 *   now()                       측정용 현재 시각(ms). 테스트에서 바꾼다
 *   pick / scan / watch / genId 테스트용 교체 지점
 */
import { ref, computed } from 'vue'
import { diffFolder } from '../../utils/folderDiff'
import { isCopyOfOther } from '../../utils/folderDedupe'
import {
  FOLDER_MAX_FILES,
  isFolderPickerSupported,
  pickDirectory,
  scanDirectory,
  watchDirectory
} from '../../utils/folderSource'
import { createFolderIdb } from '../../utils/folderIdb'
import { isTransientUploadError } from '../../utils/uploadRetry.js'
import { countBucket, bytesBucket, durationBucket, roomKindOfScope, safeRoomKind, safeTrack, createSyncReporter } from '../../utils/folderMetrics'

export const PRESIGN_BATCH = 50
export const VERIFY_MS = 10 * 60 * 1000
export const STABLE_MS = 1000
const MAX_RETRY = 3
/** 올리지 못한 파일을 다시 보내기까지의 간격 (1번 실패, 2번 실패 뒤) */
const RETRY_GAPS_MS = [5000, 15000]
/** 네트워크 문제로 전송이 통째로 멈춘 뒤의 간격 (1번째, 2번째, 3번째 이후) */
const HALT_GAPS_MS = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000]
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
  const now = deps.now || (() => Date.now())
  const mx = (name, params) => safeTrack(track, name, params)
  const kindOf = (scope) => {
    try { return safeRoomKind(deps.roomKindOf ? deps.roomKindOf(scope) : roomKindOfScope(scope)) } catch { return 'other' }
  }

  const supported = isFolderPickerSupported(win)
  /** 메뉴를 보여 줄지: 지원 브라우저 + 백엔드가 폴더 공유를 지원(/health features). 백엔드가 늦게 배포돼도 안전하게 숨는다 */
  const enabled = ref(false)
  /** 백엔드가 알려 준 기능 목록 ('folder-share-private' 이 있어야 그룹·1:1 방에서 쓴다) */
  const features = ref([])
  const fetchFeatures = deps.fetchFeatures || (async () => {
    // 첫 화면 목록 요청과 연결을 두고 다투지 않도록 잠깐 뒤에 확인한다
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const base = import.meta.env?.VITE_API_URL || 'http://localhost:3001'
    const res = await fetch(`${base}/health`)
    const body = await res.json()
    return Array.isArray(body?.features) ? body.features : []
  })
  /** 백엔드 지원 확인이 끝나면 resolve (begin·restore 가 기다린다) */
  const ready = supported
    ? Promise.resolve().then(fetchFeatures).then((f) => {
      features.value = Array.isArray(f) ? f : []
      enabled.value = features.value.includes('folder-share')
    }).catch(() => { enabled.value = false })
    : Promise.resolve()

  const state = ref('idle')
  const pending = ref(null)
  const error = ref('')
  const folderId = ref('')
  const root = ref('')
  const roomId = ref('')
  /** 공유를 시작한 범위 ('ip' | 'prv:...') */
  const shareScope = ref('')
  const count = ref(0)
  /** 방에 이미 같은 내용이 있어(다른 출처) 올리지 않고 건너뛴 파일 수 */
  const skippedDup = ref(0)
  const busy = ref(false)
  const uploadedCount = computed(() => count.value)

  let handle = null
  let entries = {} // 매니페스트: relPath → { size, lastModified, fileName }
  let pendingScan = null
  let stopWatch = null
  let verifyTimer = null
  let stableTimer = null
  let suspendedPrev = false
  /**
   * 한 브라우저에서 폴더 공유는 하나만: 새로 공유를 시작하는 탭이 잠금을 빼앗고(steal),
   * 빼앗긴 탭은 그 자리에서 공유를 끝낸다 (Web Locks 가 없는 브라우저는 그냥 통과)
   */
  let releaseLock = null
  function acquireLock() {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : null
    if (!locks?.request) return Promise.resolve(true)
    if (releaseLock) return Promise.resolve(true)
    return new Promise((resolve) => {
      let held = false
      locks.request('cs-folder-share', { steal: true }, () => {
        held = true
        resolve(true)
        return new Promise((r) => { releaseLock = () => { releaseLock = null; r() } })
      }).catch(() => {
        if (!held) { resolve(false); return }
        // 다른 탭이 새 폴더 공유를 시작하며 잠금을 가져감 → 이 탭의 공유는 끝
        releaseLock = null
        endShare('other_tab')
      })
    })
  }
  let ticking = false
  let rerun = false
  /** 측정용: 지금 공유 한 번의 정보 { startedAt, roomKind, reporter, ended } */
  let session = null
  function onPageHide(e) {
    if (e && e.persisted) return
    reportEnd('page_leave', { transport_type: 'beacon' })
  }
  function beginSession(roomKind) {
    session = { startedAt: now(), roomKind, reporter: createSyncReporter({ track, now }), ended: false }
    win?.addEventListener?.('pagehide', onPageHide)
  }
  /** 공유 종료 측정 (한 번만). 남은 변경 수도 함께 보낸다 */
  function reportEnd(reason, extra = {}) {
    const s = session
    if (!s || s.ended) return
    s.ended = true
    win?.removeEventListener?.('pagehide', onPageHide)
    s.reporter.flush(extra)
    mx('folder_share_end', { reason, duration_bucket: durationBucket(now() - s.startedAt), ...extra })
  }
  const lastSeen = new Map() // relPath → "size:lastModified" (직전 스캔)
  const failures = new Map() // relPath → { sig, n, nextAt }
  // 네트워크 문제로 멈춘 상태. 연달아 MAX_RETRY번 멈추면 자동 재시도를 그만두고, 다시 온라인이 되거나 새 파일이 생기면 이어 간다
  const halt = { rounds: 0, until: 0, newFiles: false, sigs: new Map() } // sigs: relPath → sig (멈췄을 때 못 보낸 파일)
  let retryTimer = null

  const sigOf = (file) => `${file.size}:${file.lastModified}`
  const setError = (code) => { error.value = code; if (code) track('folder_share_error', { code }) }
  const syncCount = () => {
    count.value = Object.values(entries).filter((e) => !e.skipped).length
    skippedDup.value = Object.values(entries).filter((e) => e.skipped).length
  }

  /**
   * 올리기 전에 방에 같은 내용(지문)이 이미 있고 그 중 하나라도 내 폴더가 올린 게 아니면 건너뛸 항목으로 가른다.
   * 백엔드가 'content-hash' 를 모르거나 지문을 못 구하면 거르지 않는다(기존 동작).
   */
  async function splitDuplicates(items) {
    if (!features.value.includes('content-hash') || !deps.contentHash || !deps.roomHashes) return { send: items, dup: [] }
    let room
    try { room = deps.roomHashes(roomId.value) } catch { return { send: items, dup: [] } }
    if (!room || room.size === 0) return { send: items, dup: [] }
    const send = []
    const dup = []
    // 내 폴더가 올린 파일의 서버 이름 → 폴더 안 경로
    const relOf = new Map(Object.entries(entries).filter(([, e]) => e && e.fileName).map(([rel, e]) => [e.fileName, rel]))
    for (const it of items) {
      let h = null
      try { h = await deps.contentHash(it.file, { scope: shareScope.value || 'ip', roomId: roomId.value }) } catch { h = null }
      const hit = h ? room.get(h) : null
      const isCopy = (x) => isCopyOfOther(x, { folderId: folderId.value, root: root.value, relPath: it.relPath, relOf })
      if (hit && hit.some(isCopy)) dup.push(it)
      else send.push(it)
    }
    return { send, dup }
  }

  /** 이 방(ip)에서 쓸 수 있는 범위인지: 'ok' | 'global' | 'private' | 'off' */
  function scopeAvailability(scope) {
    if (!enabled.value) return 'off'
    if (scope === 'ip') return 'ok'
    if (scope === 'global') return 'global'
    // 그룹·1:1 방: 백엔드가 암호화 경로를 받을 수 있을 때만
    return features.value.includes('folder-share-private') ? 'ok' : 'private'
  }

  /** 탭을 나가면 공유가 끝나므로 기록을 남기지 않는다 (예전 버전이 남긴 기록은 restore 가 지운다) */
  async function persist() {}

  function clearHalt() {
    halt.rounds = 0
    halt.until = 0
    halt.newFiles = false
    halt.sigs.clear()
  }

  /** 멈춘 상태에서 지금 보내도 되는지. 계속 막혀 있으면 새로 생기거나 바뀐 파일이 있을 때만 다시 해 본다 */
  function mayUpload(items) {
    if (!halt.rounds) return true
    halt.newFiles = items.some((it) => halt.sigs.get(it.relPath) !== sigOf(it.file))
    return now() >= halt.until && (halt.rounds < MAX_RETRY || halt.newFiles)
  }

  /** 못 보낸 파일이 남았으면 정해진 때에 한 번 더 살핀다. 이미 다 써 버린 재시도는 예약하지 않는다 */
  function scheduleRetry() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    if (state.value !== 'live') return
    let at = Infinity
    if (halt.rounds) {
      if (halt.rounds < MAX_RETRY || halt.newFiles) at = halt.until
    } else {
      for (const f of failures.values()) if (f.n < MAX_RETRY) at = Math.min(at, f.nextAt)
    }
    if (at === Infinity) return
    retryTimer = setTimeout(() => { retryTimer = null; tick() }, Math.max(STABLE_MS, at - now()))
  }

  /** 사용자가 '다시 시도'를 눌렀거나 다시 온라인이 됐을 때: 처음부터 다시 세고 바로 살핀다 */
  function retryNow() {
    if (state.value !== 'live') return
    failures.clear()
    clearHalt()
    return tick()
  }

  const onOnline = () => { if (halt.rounds) retryNow() }

  /** 파일 목록을 50개씩 올린다. 올라간 것은 매니페스트에 기록. 올라간 파일 수를 돌려준다 */
  async function uploadItems(allItems) {
    let ok = 0
    const { send: items, dup } = await splitDuplicates(allItems)
    for (const it of dup) {
      // 다시 계산하지 않도록 기록한다. 그 파일이 바뀌면(size/lastModified) diffFolder 가 다시 판단하게 한다
      entries[it.relPath] = { size: it.file.size, lastModified: it.file.lastModified, skipped: true }
      failures.delete(it.relPath)
    }
    if (dup.length) syncCount()
    for (let i = 0; i < items.length; i += PRESIGN_BATCH) {
      const chunk = items.slice(i, i + PRESIGN_BATCH)
      const byFile = new Map()
      const files = chunk.map((it) => {
        byFile.set(it.file, it)
        return it.file
      })
      let halted = false
      const gaveUp = new Set() // 다시 보내도 소용없거나(한도·404 등) 사용자가 취소한 파일
      // 그룹·1:1 방도 같은 평문 정보를 넘긴다. 잠그는 일은 업로드 경로(App → useFileManager)가 방 열쇠로 한다
      const infoOf = (file) => {
        const it = byFile.get(file)
        return { id: folderId.value, path: it.pathParts, root: root.value }
      }
      const done = []
      await deps.upload(files, {
        roomId: roomId.value,
        scope: shareScope.value || 'ip',
        folder: infoOf,
        onResult: (file, result) => { done.push([file, result]) },
        onHalted: () => { halted = true },
        onFailed: (file, error) => { if (!isTransientUploadError(error)) gaveUp.add(file) },
        onCancelled: (file) => { gaveUp.add(file) },
        onRetry: retryNow
      })
      for (const [file, result] of done) {
        const it = byFile.get(file)
        if (!it || !result?.fileName) continue
        entries[it.relPath] = { size: file.size, lastModified: file.lastModified, fileName: result.fileName }
        failures.delete(it.relPath)
        ok += 1
      }
      if (done.length) clearHalt()
      if (halted) {
        // 파일이 아니라 네트워크 문제다: 파일별 실패로 세지 않고, 남은 묶음도 보내지 않고 전체를 쉰다
        halt.sigs.clear()
        for (const it of items.slice(i)) {
          if (!done.some(([f]) => f === it.file)) halt.sigs.set(it.relPath, sigOf(it.file))
        }
        halt.until = now() + HALT_GAPS_MS[Math.min(halt.rounds, HALT_GAPS_MS.length - 1)]
        halt.rounds += 1
        halt.newFiles = false
        syncCount()
        await persist()
        break
      }
      // 올리지 못한 파일은 실패로 세어 같은 상태로 3번까지만 다시 시도한다
      for (const it of chunk) {
        if (done.some(([f]) => f === it.file)) continue
        const sig = sigOf(it.file)
        const prev = failures.get(it.relPath)
        const n = gaveUp.has(it.file) ? MAX_RETRY : (prev && prev.sig === sig ? prev.n + 1 : 1)
        failures.set(it.relPath, { sig, n, nextAt: now() + (RETRY_GAPS_MS[n - 1] || 0) })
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
    const scope = deps.getScope?.()
    mx('folder_share_click', { room_kind: kindOf(scope) })
    if (scopeAvailability(scope) !== 'ok') return false
    if (state.value === 'scanning' || state.value === 'pending') return false
    // 이미 공유 중이면 새 폴더를 고르는 동안 잠시 멈춰 둔다. [공유 시작]을 누르면 이전 공유는 끝나고, 취소하면 이어 간다
    if (state.value === 'live') { stopWatching(); suspendedPrev = true }
    const rid = deps.getRoomId ? deps.getRoomId(scope) : (scope === 'ip' ? deps.getIpRoomId?.() : null)
    if (!rid) { setError('NO_ROOM'); return false }
    const blocked = deps.canStart?.()
    if (blocked) { setError(blocked); return false }
    let picked
    try {
      picked = await pick()
    } catch (e) {
      mx('folder_share_pick', { result: 'fail' })
      setError('PICK_FAILED')
      resumePrev()
      return false
    }
    if (!picked) { mx('folder_share_pick', { result: 'cancel' }); resumePrev(); return false }
    mx('folder_share_pick', { result: 'picked' })
    state.value = 'scanning'
    let scanReported = false
    try {
      const result = await scan(picked)
      const recent = [...result.entries]
        .sort((a, b) => b.file.lastModified - a.file.lastModified)
        .slice(0, 3)
        .map((e) => ({ relPath: e.relPath, name: e.file.name, size: e.file.size, lastModified: e.file.lastModified }))
      const left = deps.getDailyRemaining?.()
      pendingScan = { handle: picked, result, roomId: rid, scope }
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
      // 확인 단계 없이 바로 시작한다 (owner 요청). 너무 많거나 비어 있으면 시작하지 않고 알린다
      const scanBase = {
        files_bucket: countBucket(result.entries.length),
        bytes_bucket: bytesBucket(result.totalBytes),
        quota_exceeded: pending.value.quotaExceeded ? 'yes' : 'no'
      }
      scanReported = true
      mx('folder_share_scan', { result: result.overLimit ? 'too_many' : (result.entries.length === 0 ? 'empty' : 'ok'), ...scanBase })
      if (result.overLimit || result.entries.length === 0) {
        pendingScan = null
        pending.value = null
        state.value = 'idle'
        resumePrev()
        setError(result.overLimit ? 'TOO_MANY' : 'EMPTY')
        return false
      }
      state.value = 'pending'
      return await confirm()
    } catch (e) {
      if (!scanReported) mx('folder_share_scan', { result: 'fail', files_bucket: '0', bytes_bucket: 'lt10m', quota_exceeded: 'no' })
      pendingScan = null
      state.value = 'idle'
      resumePrev()
      setError('SCAN_FAILED')
      return false
    }
  }

  function cancel() {
    pendingScan = null
    pending.value = null
    if (state.value === 'pending' || state.value === 'scanning') state.value = 'idle'
    if (error.value === 'TOO_MANY') error.value = ''
    resumePrev()
  }

  /** 새 폴더 고르기를 그만두면 멈춰 둔 이전 공유를 이어 간다 */
  function resumePrev() {
    if (!suspendedPrev) return
    suspendedPrev = false
    if (!folderId.value) return
    state.value = 'live'
    startWatching()
    tick()
  }

  /** 지금 공유를 끝낸다: 감시 중단 + 서버에 offline 알림. 이미 올라간 파일은 방에 남는다(늦게 들어온 기기도 받게) */
  function endShare(reason = 'other') {
    reportEnd(reason)
    session = null
    const prev = { roomId: roomId.value, folderId: folderId.value }
    stopWatching()
    if (prev.folderId) { try { deps.unregister?.(prev) } catch { /* 소켓이 끊겨 있으면 서버가 끊김으로 처리 */ } }
    handle = null
    entries = {}
    lastSeen.clear()
    failures.clear()
    folderId.value = ''
    root.value = ''
    roomId.value = ''
    shareScope.value = ''
    syncCount()
    if (state.value === 'live') state.value = 'idle'
    // 2026-12-17 이후 삭제: folder_share_end 로 대체됨 (비교 기간 동안 같이 보낸다)
    if (prev.folderId) track('folder_share_stop', {})
  }

  /** [공유 시작] */
  async function confirm() {
    if (state.value !== 'pending' || !pendingScan || pending.value?.overLimit || pending.value?.empty) return false
    const { handle: h, result, roomId: rid, scope } = pendingScan
    // 이전 공유(이 탭)가 있으면 끝내고, 다른 탭의 공유는 잠금을 빼앗아 끝낸다
    if (suspendedPrev) { suspendedPrev = false; endShare('replaced') }
    await acquireLock()
    handle = h
    roomId.value = rid
    shareScope.value = scope || 'ip'
    root.value = h.name
    folderId.value = genId()
    entries = {}
    lastSeen.clear()
    failures.clear()
    clearHalt()
    syncCount()
    pendingScan = null
    pending.value = null
    state.value = 'live'
    const roomKind = kindOf(scope)
    beginSession(roomKind)
    await register()
    busy.value = true
    try {
      const ok = await uploadItems(result.entries)
      const expected = result.entries.length - skippedDup.value
      mx('folder_share_start', {
        files: ok,
        bytes: result.totalBytes,
        files_bucket: countBucket(ok),
        bytes_bucket: bytesBucket(result.totalBytes),
        room_kind: roomKind,
        result: ok >= expected ? 'ok' : (ok === 0 ? 'fail' : 'partial'),
        skipped_dup: skippedDup.value > 0 ? 'yes' : 'no'
      })
    } catch (e) {
      mx('folder_share_start', {
        files: 0,
        bytes: result.totalBytes,
        files_bucket: countBucket(result.entries.length),
        bytes_bucket: bytesBucket(result.totalBytes),
        room_kind: roomKind,
        result: 'fail',
        skipped_dup: 'no'
      })
      setError('UPLOAD_FAILED')
    } finally {
      busy.value = false
    }
    startWatching()
    return true
  }

  async function register() {
    try {
      if (shareScope.value && shareScope.value !== 'ip') {
        // 그룹·1:1 방: 루트 이름은 방 열쇠로 잠가서(er) 보낸다. 평문 이름은 서버로 가지 않는다
        const er = await deps.encryptRoot?.({ roomId: roomId.value, root: root.value })
        if (!er) return
        await deps.register?.({ roomId: roomId.value, folderId: folderId.value, er })
        return
      }
      await deps.register?.({ roomId: roomId.value, folderId: folderId.value, root: root.value })
    } catch { /* 재연결 때 다시 보낸다 */ }
  }

  // ===== 감시와 변경 반영 =====

  function startWatching() {
    stopWatching()
    if (!handle) return
    stopWatch = watch(handle, () => tick())
    verifyTimer = setInterval(() => { verify() }, VERIFY_MS)
    win?.addEventListener?.('online', onOnline)
    scheduleRetry()
  }

  function stopWatching() {
    if (stopWatch) { try { stopWatch() } catch { /* ignore */ } stopWatch = null }
    if (verifyTimer) { clearInterval(verifyTimer); verifyTimer = null }
    if (stableTimer) { clearTimeout(stableTimer); stableTimer = null }
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    win?.removeEventListener?.('online', onOnline)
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
        if (f && f.sig === sig && (f.n >= MAX_RETRY || now() < f.nextAt)) continue
        if (lastSeen.get(item.relPath) === sig) stable.push(item)
        else waitForStable = true
      }
      lastSeen.clear()
      for (const item of result.entries) lastSeen.set(item.relPath, sigOf(item.file))

      if (stable.length && !mayUpload(stable)) stable.length = 0
      if (stable.length) {
        const oldNames = stable.filter((it) => entries[it.relPath]?.fileName).map((it) => ({ relPath: it.relPath, fileName: entries[it.relPath].fileName }))
        await uploadItems(stable)
        // 새 파일이 올라간 뒤 이전 버전을 지운다
        const stale = oldNames.filter((o) => entries[o.relPath] && entries[o.relPath].fileName !== o.fileName).map((o) => o.fileName)
        if (stale.length) await deleteMany(stale)
      }
      // 폴더가 한도를 넘어 일부만 읽었으면 지우지 않는다(안 읽은 파일을 사라진 것으로 오해하지 않게)
      if (remove.length && !result.overLimit) {
        await deleteMany(remove.filter((r) => r.fileName).map((r) => r.fileName))
        for (const r of remove) delete entries[r.relPath]
        syncCount()
        await persist()
        session?.reporter.add(remove.length)
      }
      session?.reporter.add(stable.length)
    } catch (e) {
      // 폴더 접근을 잃었으면(권한 취소, 폴더 삭제 등) 공유를 끝낸다
      if (e && (e.name === 'NotAllowedError' || e.name === 'NotFoundError' || e.name === 'SecurityError')) {
        endShare('access_lost')
      } else {
        session?.reporter.fail()
        setError('SYNC_FAILED')
      }
    } finally {
      ticking = false
      busy.value = false
    }
    session?.reporter.maybe()
    if (state.value !== 'live') return
    scheduleRetry()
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
        if (e.skipped) continue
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

  // ===== 다시 열기 · 재연결 =====

  /** 페이지를 다시 열었을 때: 탭을 나가면 공유가 끝나므로 이어 가지 않는다. 예전 버전이 남긴 기록만 지운다 */
  async function restore() {
    try { await idb.clear() } catch { /* 없으면 그만 */ }
  }

  /** 소켓 재연결: 공유자 등록을 다시 보낸다. 같은 네트워크 방이 아니게 되었으면 멈춘다 */
  async function onReconnected() {
    if (state.value !== 'live') return
    if (shareScope.value && shareScope.value !== 'ip') {
      // 그룹·1:1 방: 그 방에 더 이상 들어 있지 않으면 끝낸다
      if (deps.isJoined?.(roomId.value) === false) { endShare('left_room'); return }
      await register()
      return
    }
    const ipRoom = deps.getIpRoomId?.()
    // 네트워크가 바뀌면 이전 방의 공유는 끝낸다
    if (ipRoom && ipRoom !== roomId.value) { endShare('network_changed'); return }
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
    features,
    count: uploadedCount,
    skippedDup,
    busy,
    // 동작
    scopeAvailability,
    begin,
    cancel,
    confirm,
    restore,
    onReconnected,
    verify,
    tick,
    isMine,
    FOLDER_MAX_FILES
  }
}
