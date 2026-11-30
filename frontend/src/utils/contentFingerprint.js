/**
 * 파일 내용 지문 계산. 가능하면 Web Worker 에서(화면이 멈추지 않게), 못 쓰는 환경(테스트 등)은 메인에서 같은 함수를 돌린다.
 */
import { computeFingerprint, hmacFingerprint } from './contentFingerprintCore.js'

export { computeFingerprint, hmacFingerprint }

let worker = null
let workerBroken = false
let seq = 0
const waiting = new Map()

function getWorker() {
  if (workerBroken || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    worker = new Worker(new URL('./contentFingerprint.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const { id, fp, error } = e.data || {}
      const w = waiting.get(id)
      if (!w) return
      waiting.delete(id)
      if (error) w.reject(new Error(error))
      else w.resolve(fp)
    }
    worker.onerror = () => {
      workerBroken = true
      worker = null
      for (const w of waiting.values()) w.reject(new Error('FP_WORKER'))
      waiting.clear()
    }
    return worker
  } catch {
    workerBroken = true
    return null
  }
}

/** @param {Blob} file @returns {Promise<string>} 64자 hex. 실패하면 예외 */
export async function fingerprintOf(file) {
  const w = getWorker()
  if (!w) return computeFingerprint(file)
  try {
    return await new Promise((resolve, reject) => {
      const id = ++seq
      waiting.set(id, { resolve, reject })
      try { w.postMessage({ id, file }) } catch (e) { waiting.delete(id); reject(e) }
    })
  } catch {
    return computeFingerprint(file)
  }
}

const memo = new WeakMap() // File → Map<hashKey|'plain', Promise<string|null>>

/**
 * 방에 붙일 h 를 계산한다. 실패하면 null(업로드를 막지 않는다). 같은 파일·같은 방 열쇠는 한 번만 계산한다.
 * @param {File} file
 * @param {{kind: 'ip'|'prv'|'global', hashKey?: CryptoKey|null}} ctx
 */
export function roomHashOf(file, { kind, hashKey = null } = {}) {
  if (kind === 'global' || !file || typeof file.size !== 'number') return Promise.resolve(null)
  if (kind === 'prv' && !hashKey) return Promise.resolve(null) // 열쇠가 없으면 평문 지문을 보내지 않는다
  let perFile = memo.get(file)
  if (!perFile) { perFile = new Map(); memo.set(file, perFile) }
  const k = kind === 'prv' ? hashKey : 'plain'
  if (!perFile.has(k)) {
    perFile.set(k, (async () => {
      try {
        const fp = await fingerprintOf(file)
        return kind === 'prv' ? await hmacFingerprint(hashKey, fp) : fp
      } catch { return null }
    })())
  }
  return perFile.get(k)
}
