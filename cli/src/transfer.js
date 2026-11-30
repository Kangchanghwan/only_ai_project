/**
 * 방 암호(그룹 방)·업로드·받기. 암호화·지문·경로 잠금은 모두 frontend 모듈을 그대로 쓴다.
 * 웹과 같은 순서: 방 비밀 → 방 열쇠(deriveRoomLock)·지문 열쇠(deriveRoomHashKey) → 파일마다 잠그고 멀티파트 업로드 → publish.
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { deriveRoomLock, deriveRoomHashKey } from '../../frontend/src/utils/pairCrypto.js'
import { b64u, fromB64u, unwrapFileKeyRaw, importRawKey, decryptName, clampFileName } from '../../frontend/src/utils/lockCrypto.js'
import { computeFingerprint, hmacFingerprint } from '../../frontend/src/utils/contentFingerprintCore.js'
import { lockedUploadCore } from '../../frontend/src/services/lockedUploadCore.js'
import { multipartUpload, isMultipartFile } from '../../frontend/src/services/multipartUploader.js'
import { decryptToWriter } from '../../frontend/src/services/lockedStream.js'
import { sanitizeSegment, numberedName } from '../../frontend/src/utils/receivePath.js'
import { encryptText } from '../../frontend/src/utils/privateText.js'
import { CliError, newTextId } from './util.js'

export const MAX_FILE_BYTES = 5120 * 1024 * 1024
const UPLOAD_PART_CONCURRENCY = 3

/** 저장된 방 → 열쇠 묶음 (프로세스 안에서 한 번만 파생) */
const cryptoCache = new Map()
export async function roomCrypto(room) {
  const hit = cryptoCache.get(room.roomId)
  if (hit) return hit
  const secret = fromB64u(room.secret)
  if (secret.length !== 32) throw new CliError('bad room secret', 'BAD_SECRET')
  const lock = await deriveRoomLock(secret, room.roomId)
  const hashKey = await deriveRoomHashKey(secret, room.roomId)
  const ctx = { roomId: room.roomId, lock, hashKey }
  cryptoCache.set(room.roomId, ctx)
  return ctx
}

/** 방 열쇠로 만든 내용 지문 h (HMAC). 서버는 내용을 알 수 없다. 못 구하면 null */
const hCache = new Map()
export async function contentHash(file, hashKey) {
  const key = `${file.path || file.name}|${file.size}|${file.lastModified}`
  if (hCache.has(key)) return hCache.get(key)
  let h = null
  try { h = await hmacFingerprint(hashKey, await computeFingerprint(file)) } catch (e) { if (e?.code === 'FILE_CHANGED') throw e }
  hCache.set(key, h)
  if (hCache.size > 5000) hCache.delete(hCache.keys().next().value)
  return h
}

/** 파트 PUT: ETag 를 돌려준다 (multipartUploader 가 재시도·재서명을 맡는다) */
export async function putPart(url, blob, { signal } = {}) {
  const body = typeof blob.arrayBuffer === 'function' && !(blob instanceof Blob) ? await blob.arrayBuffer() : blob
  const res = await fetch(url, { method: 'PUT', body, signal })
  if (!res.ok) throw Object.assign(new Error(`Part upload failed: ${res.status}`), { status: res.status })
  const etag = res.headers.get('etag')
  if (!etag) throw Object.assign(new Error('ETag header missing'), { code: 'NO_ETAG', retryable: false })
  return etag
}

/**
 * 그룹 방에 파일 하나를 잠가 올린다 (웹 uploadOneLocked 와 같다).
 * @returns {Promise<{id:string, size:number}>}
 */
export async function uploadLockedFile({ api, ctx, file, h, folder, onProgress, signal }) {
  const res = await lockedUploadCore(ctx.roomId, file, ctx.lock, {
    api: api.lockedMultipartApi,
    putPart,
    ...(folder ? { folder } : {}),
    ...(h ? { h } : {}),
    signal,
    concurrency: UPLOAD_PART_CONCURRENCY,
    onProgress: ({ encPercent, upPercent }) => onProgress?.(Math.min(encPercent, upPercent))
  })
  return { id: res.id, size: res.size }
}

/** 올린 뒤 방에 알린다 (웹 App.vue 와 같은 file-uploaded 메시지) */
export function fileUploadedMessage(roomId, { id, size, h, folder }) {
  return { type: 'file-uploaded', locked: true, fileName: id, size, created: new Date().toISOString(), ...(h ? { h } : {}), ...(folder ? { folder } : {}), roomId }
}

/** 그룹 방에 텍스트 한 개를 방 열쇠로 잠가 보낸다 */
export async function sendText({ session, ctx, text }) {
  const enc = await encryptText(ctx.lock.encKey, ctx.roomId, text.trim())
  return session.publish({ type: 'text-shared', textId: newTextId(), timestamp: Date.now(), roomId: ctx.roomId, enc }, ctx.roomId)
}

/** 잠긴 파일을 풀 준비: 받기 주소·감싼 키를 받아 이름까지 푼다 */
export async function prepareLocked({ api, ctx, id }) {
  const res = await api.lockedUnlock(ctx.roomId, id, ctx.lock.verifier)
  const dkRaw = await unwrapFileKeyRaw(ctx.lock.encKey, res.wk, res.wkIv)
  const name = await decryptName(await importRawKey(dkRaw), res.en, res.enIv)
  return { url: res.url, size: res.size, ctSize: res.ctSize, dkRaw, np: fromB64u(res.np), name }
}

const exists = async (p) => { try { await fs.promises.access(p); return true } catch { return false } }

/** 같은 이름이 있으면 `이름 (1).확장자` 를 고른다 */
export async function freeName(dir, name, taken = new Set()) {
  for (let n = 0; n < 10000; n++) {
    const cand = n === 0 ? name : numberedName(name, n)
    const p = path.join(dir, cand)
    if (!taken.has(p) && !(await exists(p))) return cand
  }
  throw new CliError('NAME_EXHAUSTED')
}

/**
 * 받으면서 풀어 임시 파일에 쓰고, 끝나면 이름을 바꿔 놓는다. 실패하면 임시 파일을 지운다.
 * @param {{entry:object, dir:string, name:string, onProgress?:Function, finalName?:string, compare?:{fp:Function}}} p
 * @returns {Promise<{path:string, size:number}>}
 */
export async function downloadTo({ entry, dir, name, onProgress, overwrite = false, taken }) {
  await fs.promises.mkdir(dir, { recursive: true })
  const safe = sanitizeSegment(clampFileName(name))
  const finalName = overwrite ? safe : await freeName(dir, safe, taken)
  const finalPath = path.join(dir, finalName)
  const tmp = path.join(dir, `.${randomBytes(6).toString('hex')}.clipshare.part`)
  const fh = await fs.promises.open(tmp, 'w', 0o644)
  let written = 0
  try {
    await decryptToWriter({
      ...entry,
      onProgress,
      write: async (chunk) => { await fh.write(chunk); written += chunk.length }
    })
    await fh.close()
  } catch (e) {
    try { await fh.close() } catch { /* ignore */ }
    await fs.promises.rm(tmp, { force: true })
    throw e
  }
  try { await fs.promises.rename(tmp, finalPath) } catch (e) { await fs.promises.rm(tmp, { force: true }); throw e }
  return { path: finalPath, size: written }
}

// === 같은 네트워크(ip) 방: 평문 업로드 ===

/** ip 방 평문 지문 (서버에 평문 지문이 남는 것은 웹과 같다) */
export async function plainHash(file) {
  try { return await computeFingerprint(file) } catch { return null }
}

/** ip 방에 파일을 올린다. 100MB 이하는 한 번에 PUT, 넘으면 멀티파트 */
export async function uploadPublicFile({ api, roomId, file, h, onProgress, signal }) {
  const contentType = 'application/octet-stream'
  if (isMultipartFile(file.size)) {
    const res = await multipartUpload(roomId, file, {
      api: api.multipartApi,
      ...(h ? { h } : {}),
      signal,
      concurrency: UPLOAD_PART_CONCURRENCY,
      onProgress,
      deps: { putPart, storage: null }
    })
    return { fileName: res.fileName, url: res.fileUrl, size: res.size }
  }
  const [target] = await api.presign(roomId, [{ fileName: file.name, contentType, size: file.size, ...(h ? { h } : {}) }])
  const buf = new Uint8Array(await file.slice(0, file.size).arrayBuffer())
  const put = await fetch(target.uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: buf, signal })
  if (!put.ok) throw Object.assign(new Error(`upload failed: ${put.status}`), { status: put.status })
  onProgress?.(100)
  return { fileName: target.fileName, url: target.fileUrl, size: file.size }
}

/** 공개 주소의 파일을 받아 디스크에 쓴다 (ip 방) */
export async function downloadPublicTo({ url, dir, name, onProgress, taken }) {
  await fs.promises.mkdir(dir, { recursive: true })
  const finalName = await freeName(dir, sanitizeSegment(clampFileName(name)), taken)
  const finalPath = path.join(dir, finalName)
  const tmp = path.join(dir, `.${randomBytes(6).toString('hex')}.clipshare.part`)
  const res = await fetch(url)
  if (!res.ok || !res.body) throw Object.assign(new Error(`download failed: ${res.status}`), { status: res.status })
  const total = Number(res.headers.get('content-length')) || 0
  const fh = await fs.promises.open(tmp, 'w', 0o644)
  let loaded = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      await fh.write(value)
      loaded += value.length
      if (total) onProgress?.(Math.floor((loaded / total) * 100))
    }
    await fh.close()
  } catch (e) {
    try { await fh.close() } catch { /* ignore */ }
    await fs.promises.rm(tmp, { force: true })
    throw e
  }
  await fs.promises.rename(tmp, finalPath)
  return { path: finalPath, size: loaded }
}
