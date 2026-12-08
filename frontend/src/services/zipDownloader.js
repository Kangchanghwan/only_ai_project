/**
 * 여러 파일을 ZIP 하나로 받는다 (압축 없이 묶기만).
 *
 * - 서비스워커를 쓸 수 있으면 `/__zip/<token>`을 숨은 iframe으로 열고, 서비스워커가 파일을 차례로 받으면서
 *   바로 ZIP으로 내보낸다(메모리에 모으지 않는다). 각 파일 주소는 받기 직전에 서비스워커가 새로 받는다.
 * - 아이폰이거나 서비스워커가 없으면 메모리에 모아 Blob으로 저장한다(묶음 한도 300MB, downloadPlan.js).
 * - 방(잠긴) 파일은 받기 직전에 getLockedEntry로 60초 주소와 키를 받아, 이 기기에서 풀면서 ZIP에 넣는다.
 *   서비스워커 방식이면 서비스워커가 ZIP_NEED_KEY로 요청하고 이 탭이 답한다(키는 탭과 서비스워커 사이에서만).
 */
import { r2Service } from './r2Service'
import { canStreamViaServiceWorker, withLockedFallback } from './lockedDownloader.js'
import { buildZipParts, encodeName, zipSize, localHeader, dataDescriptor, centralHeader, endRecord, crc32, dosDateTime } from '../utils/zipWriter.js'
import { importRawKey, createDecryptor } from '../utils/lockCrypto.js'

const SW_REGISTER_TIMEOUT_MS = 3000
const SW_STALL_TIMEOUT_MS = 60000

const zipError = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra })

/** 이 기기가 메모리 방식으로 ZIP을 만드는지 (묶음 한도 결정에 쓴다) */
export const zipInMemory = () => !canStreamViaServiceWorker()

function registerZipJob(job) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => reject(zipError('ZIP_SW_TIMEOUT')), SW_REGISTER_TIMEOUT_MS)
    channel.port1.onmessage = (e) => {
      clearTimeout(timer)
      if (e.data?.ok) resolve()
      else reject(zipError('ZIP_SW_REJECTED'))
    }
    navigator.serviceWorker.controller.postMessage({ type: 'ZIP_REGISTER', ...job }, [channel.port2])
  })
}

function streamViaServiceWorker({ entries, zipName, total, exact, onProgress, getLockedEntry }) {
  const token = (globalThis.crypto.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '')
  return registerZipJob({ token, apiUrl: r2Service.apiUrl, zipName, entries: entries.map(({ source, ...e }) => e), exact }).then(
    () =>
      new Promise((resolve, reject) => {
        let stall
        const frame = document.createElement('iframe')
        const cleanup = () => {
          clearTimeout(stall)
          navigator.serviceWorker.removeEventListener('message', onMessage)
          setTimeout(() => frame.remove(), 1000)
        }
        const arm = () => {
          clearTimeout(stall)
          stall = setTimeout(() => { cleanup(); reject(zipError('ZIP_STALLED')) }, SW_STALL_TIMEOUT_MS)
        }
        function onMessage(e) {
          const d = e.data
          if (d && d.type === 'ZIP_NEED_KEY' && d.token === token) {
            arm()
            answerKeyRequest(entries[d.index], e.ports?.[0], getLockedEntry)
            return
          }
          if (!d || d.type !== 'ZIP_PROGRESS' || d.token !== token) return
          arm()
          if (d.error) { cleanup(); reject(zipError(d.error)); return }
          onProgress?.(total ? Math.min(100, Math.floor((d.loaded / total) * 100)) : 0)
          if (d.done) { cleanup(); resolve() }
        }
        navigator.serviceWorker.addEventListener('message', onMessage)
        arm()
        frame.style.display = 'none'
        frame.src = `/__zip/${token}`
        document.body.appendChild(frame)
      })
  )
}

/** 서비스워커의 키 요청에 답한다. 실패하면 ok:false (서비스워커가 ZIP을 오류로 끝낸다) */
async function answerKeyRequest(entry, port, getLockedEntry) {
  if (!port) return
  try {
    if (!entry?.locked || !getLockedEntry) throw new Error('NO_KEY')
    const p = await getLockedEntry(entry.source)
    port.postMessage({ ok: true, url: p.url, fallbackUrl: p.fallbackUrl || null, dk: p.dkRaw, np: p.np })
  } catch {
    port.postMessage({ ok: false })
  }
}

/** 메모리 방식에서 방(잠긴) 파일 하나를 받아 풀어 평문 조각으로. sink가 있으면 조각을 모으지 않고 sink로 넘긴다 */
async function readLockedEntry(entry, getLockedEntry, fetchImpl, onBytes, sink = null) {
  let p
  try {
    p = await getLockedEntry(entry.source)
  } catch {
    throw zipError('ZIP_KEY_FAILED')
  }
  let response
  try {
    response = await withLockedFallback(fetchImpl, p.fallbackUrl)(p.url)
  } catch {
    throw zipError('ZIP_DOWNLOAD_FAILED')
  }
  if (!response.ok || !response.body) throw zipError('ZIP_DOWNLOAD_FAILED', { status: response.status })
  const reader = response.body.getReader()
  const decryptor = createDecryptor(await importRawKey(p.dkRaw), p.np, entry.size)
  const chunks = []
  let got = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onBytes(value.length * (entry.size / Math.max(1, p.ctSize || entry.size)))
      for (const piece of await decryptor.push(value)) {
        got += piece.length
        if (sink) await sink(piece)
        else chunks.push(piece)
      }
    }
    decryptor.finish()
  } catch {
    throw zipError('ZIP_DECRYPT_FAILED')
  }
  return sink ? got : chunks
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

/** 메모리로 ZIP을 모을 때의 상한. 넘으면 기기가 멈추기 전에 안내한다 (묶음 한도 300MB보다 여유 있게) */
export const ZIP_MEMORY_HARD_LIMIT = 400 * 1024 * 1024

/** 파일 저장 창(showSaveFilePicker)으로 디스크에 바로 쓸 수 있는지 */
export const canSaveToFile = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function'

/** 항목 하나를 받아 조각마다 sink(chunk)로 넘기고, 받은 바이트 수를 돌려준다 */
async function pumpEntry(entry, { getLockedEntry, fetchImpl, getUrl, report, sink }) {
  if (entry.locked) {
    if (!getLockedEntry) throw zipError('ZIP_KEY_FAILED')
    return readLockedEntry(entry, getLockedEntry, fetchImpl, report, sink)
  }
  let response
  try {
    response = await fetchImpl(await getUrl(entry))
  } catch {
    throw zipError('ZIP_DOWNLOAD_FAILED')
  }
  if (!response.ok || !response.body) throw zipError('ZIP_DOWNLOAD_FAILED', { status: response.status })
  const reader = response.body.getReader()
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    got += value.length
    report(value.length)
    await sink(value)
  }
  return got
}

/** 저장 창으로 고른 파일에 ZIP을 조각 단위로 바로 쓴다 (전체를 메모리에 모으지 않는다) */
async function zipToFile({ entries, zipName, total, exact, onProgress, fetchImpl, getUrl, getLockedEntry }) {
  let handle
  try {
    handle = await window.showSaveFilePicker({ suggestedName: zipName, types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }] })
  } catch (err) {
    throw zipError(err?.name === 'AbortError' ? 'ZIP_SAVE_CANCELLED' : 'ZIP_SAVE_FAILED')
  }
  const writable = await handle.createWritable()
  const dos = dosDateTime(new Date())
  const central = []
  let offset = 0
  let loaded = 0
  const report = (n) => {
    loaded += n
    onProgress?.(total ? Math.min(99, Math.floor((loaded / total) * 100)) : 0)
  }
  try {
    for (const entry of entries) {
      const nameBytes = encodeName(entry.name)
      const head = localHeader(nameBytes, dos)
      await writable.write(head)
      let crc = 0
      const sink = async (chunk) => {
        crc = crc32(chunk, crc)
        await writable.write(chunk)
      }
      const got = await pumpEntry(entry, { getLockedEntry, fetchImpl, getUrl, report, sink })
      if (exact && got !== entry.size) throw zipError('ZIP_SIZE_MISMATCH')
      await writable.write(dataDescriptor(crc, got))
      central.push(centralHeader(nameBytes, dos, crc, got, offset))
      offset += head.length + got + 16
    }
    const centralSize = central.reduce((n, c) => n + c.length, 0)
    for (const c of central) await writable.write(c)
    await writable.write(endRecord(entries.length, centralSize, offset))
    await writable.close()
  } catch (err) {
    try { await writable.abort() } catch { /* 이미 닫힘 */ }
    throw err
  }
  onProgress?.(100)
}

/** 메모리 방식: 파일을 차례로 받아 모은 뒤 ZIP Blob으로 저장한다 */
export async function zipInMemoryDownload({ entries, zipName, total, exact = true, onProgress, fetchImpl = fetch, getUrl = (e) => r2Service.getDownloadUrl(e.roomId, e.file), getLockedEntry = null, preferFile = true }) {
  // 저장 창을 쓸 수 있으면 디스크로 바로 흘려 보낸다 (메모리 한도 없음)
  if (preferFile && canSaveToFile()) {
    return zipToFile({ entries, zipName, total, exact, onProgress, fetchImpl, getUrl, getLockedEntry })
  }
  const sum = total || entries.reduce((n, e) => n + (e.size || 0), 0)
  if (sum > ZIP_MEMORY_HARD_LIMIT) throw zipError('ZIP_TOO_LARGE_FOR_DEVICE')
  const items = []
  let loaded = 0
  const report = (n) => {
    loaded += n
    onProgress?.(total ? Math.min(99, Math.floor((loaded / total) * 100)) : 0)
  }
  for (const entry of entries) {
    const chunks = []
    const got = await pumpEntry(entry, { getLockedEntry, fetchImpl, getUrl, report, sink: (c) => { chunks.push(c) } })
    if (exact && got !== entry.size) throw zipError('ZIP_SIZE_MISMATCH')
    items.push({ name: entry.name, chunks })
  }
  const blob = new Blob(buildZipParts(items), { type: 'application/zip' })
  saveBlob(blob, zipName)
  onProgress?.(100)
}

/**
 * @param {object} p
 * @param {Array<{roomId:string,name:string,size:number}>} p.files 받을 파일 (목록의 이름·크기)
 * @param {string[]} p.names ZIP 안 이름 (zipEntryNames 결과, files와 같은 순서)
 * @param {string} p.zipName 저장 파일 이름
 * @param {boolean} [p.exactSizes=true] 크기가 정확하면 받은 바이트 수를 검사하고 ZIP 길이를 미리 알린다
 * @param {(file:object)=>Promise<{url,dkRaw,np,ctSize}>} [p.getLockedEntry] 방(잠긴) 파일의 받기 주소·키 (받기 직전에 부른다)
 * @param {(percent:number)=>void} [p.onProgress]
 */
export async function downloadZip({ files, names, zipName, exactSizes = true, onProgress, getLockedEntry = null }) {
  const entries = files.map((f, i) => ({ roomId: f.roomId, file: f.name, name: names[i], size: f.size, locked: !!f.locked, source: f }))
  const total = zipSize(entries.map((e) => ({ nameBytes: encodeName(e.name), size: e.size })))
  if (canStreamViaServiceWorker()) {
    try {
      return await streamViaServiceWorker({ entries, zipName, total, exact: exactSizes, onProgress, getLockedEntry })
    } catch (err) {
      // 등록 단계에서 실패하면 메모리 방식으로 넘어간다. 받는 중 실패는 그대로 알린다
      if (err?.code !== 'ZIP_SW_TIMEOUT' && err?.code !== 'ZIP_SW_REJECTED') throw err
    }
  }
  return zipInMemoryDownload({ entries, zipName, total, exact: exactSizes, onProgress, getLockedEntry })
}
