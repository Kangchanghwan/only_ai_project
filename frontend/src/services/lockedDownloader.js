/**
 * 잠긴 파일 풀기 + 받기.
 *
 * 1) 메타(salt) 조회 → 2) 비밀번호로 verifier 파생(이번 접속에서 같은 salt를 풀었으면 생략)
 * → 3) 서버가 verifier를 확인하면 60초 다운로드 URL과 감싼 키를 준다 → 4) 이 기기에서 키·파일명을 푼다
 * → 5) 받으면서 푼다: 서비스워커 스트리밍(큰 파일도 메모리에 올리지 않음), 안 되면 메모리 복호화(500MB까지).
 * 풀린 내용은 서버로 다시 보내지 않는다.
 */
import { r2Service } from './r2Service.js'
import { t } from '../i18n/translate.js'
import {
  LOCK_VERSION, RECORD_SIZE, deriveLock, unwrapFileKeyRaw, importRawKey, decryptName, fromB64u, b64u
} from '../utils/lockCrypto.js'
import { buildLockedLink } from '../utils/lockedLink.js'
import { decryptToWriter } from './lockedStream.js'
import { withScreenOn } from './wakeLock.js'
import { looksBlocked, markR2DirectBlocked } from '../utils/r2Reachability.js'

export { decryptToWriter }

const MB = 1024 * 1024
/** 메모리 복호화 상한 (평문). 넘으면 다른 기기에서 받도록 안내한다 */
const MEMORY_DECRYPT_LIMIT = 500 * MB
const SW_REGISTER_TIMEOUT_MS = 3000
const SW_STALL_TIMEOUT_MS = 60000

const lockError = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra })

/** iOS(아이패드 데스크톱 모드 포함)는 서비스워커 스트리밍 다운로드가 불안정해 메모리 방식으로 받는다 */
function isIOS(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '', touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0) {
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)
}

export function canStreamViaServiceWorker() {
  return typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller && !isIOS()
}

/** 서비스워커에 다운로드 작업을 등록한다 (키는 이 탭과 서비스워커 사이에서만 오간다) */
function registerJob(job) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => reject(lockError('LOCK_SW_TIMEOUT')), SW_REGISTER_TIMEOUT_MS)
    channel.port1.onmessage = (e) => {
      clearTimeout(timer)
      if (e.data?.ok) resolve()
      else reject(lockError('LOCK_SW_REJECTED'))
    }
    navigator.serviceWorker.controller.postMessage({ type: 'LOCKED_REGISTER', ...job }, [channel.port2])
  })
}

async function streamViaServiceWorker({ url, size, ctSize, dkRaw, np, name, onProgress }) {
  const token = (globalThis.crypto.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '')
  await registerJob({ token, url, size, ctSize, dk: dkRaw, np, name })
  return new Promise((resolve, reject) => {
    let stall
    const frame = document.createElement('iframe')
    const cleanup = () => {
      clearTimeout(stall)
      navigator.serviceWorker.removeEventListener('message', onMessage)
      setTimeout(() => frame.remove(), 1000)
    }
    const arm = () => {
      clearTimeout(stall)
      stall = setTimeout(() => { cleanup(); reject(lockError('LOCK_DOWNLOAD_STALLED')) }, SW_STALL_TIMEOUT_MS)
    }
    function onMessage(e) {
      const d = e.data
      if (!d || d.type !== 'LOCKED_PROGRESS' || d.token !== token) return
      arm()
      if (d.error) { cleanup(); reject(lockError(d.error)); return }
      onProgress?.(ctSize ? Math.min(100, Math.floor((d.loaded / ctSize) * 100)) : 0)
      if (d.done) { cleanup(); resolve() }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    arm()
    frame.style.display = 'none'
    frame.src = `/__locked/${token}`
    document.body.appendChild(frame)
  })
}

/**
 * 암호문 받기 fetch. presigned(R2 직접)가 네트워크 오류로 끝나면(학교 망 등 R2 차단)
 * 세션 플래그를 켜고 우리 도메인 경로(fallbackUrl)로 한 번 다시 받는다. HTTP 오류는 그대로 둔다.
 */
export function withLockedFallback(fetchImpl, fallbackUrl) {
  return async (url, init) => {
    try {
      return await fetchImpl(url, init)
    } catch (err) {
      if (!fallbackUrl || fallbackUrl === url || init?.signal?.aborted || !looksBlocked()) throw err
      console.warn('[lockedDownloader] R2 직접 받기 실패 → 우리 도메인 경로로 재시도')
      markR2DirectBlocked()
      return fetchImpl(fallbackUrl, init)
    }
  }
}

/** 서비스워커가 받기에 실패했을 때 우리 도메인 경로로 다시 해 볼 만한 오류인지 */
const SW_RETRYABLE = new Set(['LOCK_DOWNLOAD_NETWORK', 'LOCK_DOWNLOAD_FAILED'])

/** 파일 저장 창(showSaveFilePicker)으로 디스크에 바로 쓸 수 있는지 */
const canSaveToFile = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function'

/** 서비스워커 스트리밍이나 저장 창 스트리밍으로 큰 파일도 메모리에 모으지 않고 받을 수 있는지 */
const canStreamToDisk = () => canStreamViaServiceWorker() || canSaveToFile()

/**
 * 받으면서 복호화한다. sink가 있으면 평문 조각을 모으지 않고 sink로 넘기고(null 반환),
 * 없으면 메모리에 모아 Blob으로 돌려준다 (서비스워커를 못 쓸 때).
 */
export async function decryptInMemory({ url, size, ctSize, dkRaw, np, onProgress, fetchImpl = fetch, sink = null, fallbackUrl = null }) {
  if (!sink && size > MEMORY_DECRYPT_LIMIT) throw lockError('LOCK_TOO_LARGE_FOR_DEVICE')
  fetchImpl = withLockedFallback(fetchImpl, fallbackUrl)
  if (sink) {
    await decryptToWriter({ url, size, ctSize, dkRaw, np, onProgress, fetchImpl, write: sink })
    return null
  }
  const parts = []
  await decryptToWriter({ url, size, ctSize, dkRaw, np, onProgress, fetchImpl, write: (p) => { parts.push(p) } })
  return new Blob(parts, { type: 'application/octet-stream' })
}

/** 저장 창으로 고른 파일에 복호화한 내용을 바로 쓴다. 저장 창을 못 열면 false(메모리 방식으로 넘어감), 사용자가 닫으면 'cancelled' */
async function decryptToFile(job) {
  let handle
  try {
    handle = await window.showSaveFilePicker({ suggestedName: job.name })
  } catch (err) {
    return err?.name === 'AbortError' ? 'cancelled' : false
  }
  const writable = await handle.createWritable()
  try {
    await decryptInMemory({ ...job, sink: (chunk) => writable.write(chunk) })
    await writable.close()
  } catch (err) {
    try { await writable.abort() } catch { /* 이미 닫힘 */ }
    throw err
  }
  return true
}

function saveBlob(blob, name) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}

/** 받으면서 풀어 저장한다 */
async function downloadLocked(job) {
  if (canStreamViaServiceWorker()) {
    try {
      return await streamViaServiceWorker(job)
    } catch (err) {
      // R2 직접 받기가 막혔으면 우리 도메인 경로로 한 번 더 (서비스워커가 첫 바이트 전에 실패한 경우)
      if (job.fallbackUrl && job.fallbackUrl !== job.url && SW_RETRYABLE.has(err?.code) && looksBlocked()) {
        if (err.code === 'LOCK_DOWNLOAD_NETWORK') markR2DirectBlocked()
        console.warn('[lockedDownloader] 서비스워커 R2 받기 실패 → 우리 도메인 경로로 재시도')
        return downloadLocked({ ...job, url: job.fallbackUrl, fallbackUrl: null })
      }
      // 등록 단계에서 실패하면 메모리 방식으로 넘어간다. 전송 중 실패는 그대로 알린다
      if (err?.code !== 'LOCK_SW_TIMEOUT' && err?.code !== 'LOCK_SW_REJECTED') throw err
    }
  }
  if (canSaveToFile()) {
    const r = await decryptToFile(job)
    if (r === true || r === 'cancelled') return
  }
  const blob = await decryptInMemory(job)
  saveBlob(blob, job.name)
}

/**
 * 잠긴 파일을 푼다.
 * @param {object} p
 * @param {string} p.roomId
 * @param {string} p.id 서버 파일 id
 * @param {string} [p.password] 없으면 이번 접속에서 같은 salt를 푼 적이 있을 때만 성공 (아니면 NEED_PASSWORD)
 * @param {ReturnType<import('../composables/items/useLockState').useLockState>} p.lockState
 * @param {(name:string)=>void} [p.onName] 파일명을 푼 순간
 * @param {(percent:number)=>void} [p.onProgress]
 * @param {boolean} [p.download=true]
 * @returns {Promise<{name:string}>}
 */
/**
 * 잠긴 파일을 증명과 함께 지운다.
 * 내가 올린 파일이면 삭제 키, 아니면 이번 접속에서 확인한 비밀번호(같은 salt)의 확인값을 쓴다.
 * 둘 다 없으면 서버에 묻지 않고 NEED_PASSWORD를 던진다 (화면에는 삭제 버튼이 없어야 하는 경우).
 */
export async function deleteLockedWithProof({ roomId, id, lockState }) {
  const deleteKey = lockState.deleteKeyFor(roomId, id)
  if (deleteKey) return r2Service.deleteLockedFile(roomId, id, { deleteKey })
  const meta = await r2Service.lockedMeta(roomId, id)
  const entry = lockState.keyFor(meta.salt)
  if (!entry) throw Object.assign(new Error(t('lock.errors.deleteForbidden')), { code: 'NEED_PASSWORD' })
  return r2Service.deleteLockedFile(roomId, id, { verifier: entry.verifier })
}

/**
 * 이미 열쇠가 있는 잠긴 파일(방 파일, 이번 접속에서 비밀번호를 확인한 파일)을 받을 준비를 한다.
 * 서버가 확인값을 맞혀야 60초 받기 주소를 주므로, 받기 직전에 부른다(여러 파일 ZIP은 파일마다 따로).
 * 열쇠가 없으면 서버에 묻지 않고 NEED_PASSWORD.
 * @returns {Promise<{url:string, fallbackUrl:string|null, size:number, ctSize:number, dkRaw:Uint8Array, np:Uint8Array, name:string}>}
 */
export async function prepareLockedEntry({ roomId, id, lockState }) {
  const meta = await r2Service.lockedMeta(roomId, id)
  if (meta.v !== LOCK_VERSION || (meta.rs && meta.rs !== RECORD_SIZE)) throw lockError('LOCK_UNSUPPORTED')
  const entry = lockState.keyFor(meta.salt)
  if (!entry) throw lockError('NEED_PASSWORD', { remaining: meta.remaining })
  const res = await r2Service.lockedUnlock(roomId, id, entry.verifier)
  const dkRaw = await unwrapFileKeyRaw(entry.encKey, res.wk, res.wkIv)
  const name = await decryptName(await importRawKey(dkRaw), res.en, res.enIv)
  lockState.rememberName(roomId, id, name)
  return { url: res.url, fallbackUrl: res.fallbackUrl || null, size: res.size, ctSize: res.ctSize, dkRaw, np: fromB64u(res.np), name }
}

/** 잠긴 파일의 원래 이름 (이번 접속에서 이미 풀었으면 서버에 묻지 않는다) */
export async function lockedNameOf({ roomId, id, lockState }) {
  return lockState.nameFor(roomId, id) || (await prepareLockedEntry({ roomId, id, lockState })).name
}

export async function openLockedFile({ roomId, id, password, lockState, onName, onProgress, download = true }) {
  const meta = await r2Service.lockedMeta(roomId, id)
  if (meta.v !== LOCK_VERSION || (meta.rs && meta.rs !== RECORD_SIZE)) throw lockError('LOCK_UNSUPPORTED')
  if (meta.remaining === 0) throw lockError('LOCKED_OUT', { remaining: 0 })
  // 스트리밍을 못 쓰는 기기에서 너무 큰 파일은 비밀번호를 묻기 전에 안내한다
  if (download && !canStreamToDisk() && meta.size > MEMORY_DECRYPT_LIMIT) throw lockError('LOCK_TOO_LARGE_FOR_DEVICE')

  let entry = lockState.keyFor(meta.salt)
  let derived = null
  if (!entry) {
    if (!password) throw lockError('NEED_PASSWORD', { remaining: meta.remaining })
    derived = await deriveLock(password, meta.salt)
    entry = { encKey: derived.encKey, verifier: derived.verifier }
  }

  const res = await r2Service.lockedUnlock(roomId, id, entry.verifier)
  if (derived) lockState.rememberKey(meta.salt, derived.encKey, derived.verifier)

  const dkRaw = await unwrapFileKeyRaw(entry.encKey, res.wk, res.wkIv)
  const dk = await importRawKey(dkRaw)
  const name = await decryptName(dk, res.en, res.enIv)
  lockState.rememberName(roomId, id, name)
  onName?.(name)

  if (download) {
    await withScreenOn(() => downloadLocked({
      url: res.url,
      fallbackUrl: res.fallbackUrl || null,
      size: res.size,
      ctSize: res.ctSize,
      dkRaw,
      np: fromB64u(res.np),
      name,
      onProgress
    }))
  }
  return { name }
}

/**
 * QR·링크로 넘길 주소를 만든다. 이번 접속에서 같은 비밀번호(salt)를 확인했거나 내가 잠근 경우에만 된다.
 * 링크에는 이 파일 하나의 키(DK)와 서버 확인값만 들어간다 (비밀번호·encKey는 넣지 않는다).
 * @returns {Promise<{url:string, name:string, size:number}>}
 */
export async function createLockedShareLink({ roomId, id, lockState, origin = window.location.origin }) {
  const meta = await r2Service.lockedMeta(roomId, id)
  const entry = lockState.keyFor(meta.salt)
  if (!entry) throw lockError('NEED_PASSWORD')
  const res = await r2Service.lockedUnlock(roomId, id, entry.verifier)
  const dkRaw = await unwrapFileKeyRaw(entry.encKey, res.wk, res.wkIv)
  const name = await decryptName(await importRawKey(dkRaw), res.en, res.enIv)
  lockState.rememberName(roomId, id, name)
  return {
    url: buildLockedLink(origin, { roomId, id, verifier: entry.verifier, key: b64u(dkRaw) }),
    name,
    size: res.size
  }
}

/**
 * QR·링크의 키로 연다 (비밀번호 입력 없음).
 * download=false면 이름·크기만 확인한다. 받을 때는 60초 URL이 만료되지 않게 다시 요청한다.
 * 링크가 손상됐으면(키·확인값 불일치) LOCK_LINK_INVALID.
 * @returns {Promise<{name:string, size:number}>}
 */
export async function openLockedLink({ roomId, id, verifier, key, download = true, onProgress }) {
  let res
  try {
    res = await r2Service.lockedUnlock(roomId, id, verifier)
  } catch (err) {
    if (err?.code === 'WRONG_PASSWORD') throw lockError('LOCK_LINK_INVALID')
    throw err
  }
  const dkRaw = fromB64u(key)
  let name
  try {
    name = await decryptName(await importRawKey(dkRaw), res.en, res.enIv)
  } catch {
    throw lockError('LOCK_LINK_INVALID')
  }
  if (download) {
    if (!canStreamToDisk() && res.size > MEMORY_DECRYPT_LIMIT) throw lockError('LOCK_TOO_LARGE_FOR_DEVICE')
    await downloadLocked({ url: res.url, fallbackUrl: res.fallbackUrl || null, size: res.size, ctSize: res.ctSize, dkRaw, np: fromB64u(res.np), name, onProgress })
  }
  return { name, size: res.size }
}
