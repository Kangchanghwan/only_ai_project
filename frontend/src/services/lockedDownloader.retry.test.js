// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decryptInMemory, withFetchRetry } from './lockedDownloader.js'
import { createFileKey, encryptRecord, recordCount, RECORD_SIZE } from '../utils/lockCrypto.js'

vi.mock('../i18n/translate.js', () => ({ t: (k) => k }))
vi.mock('./r2Service.js', () => ({ r2Service: {} }))

async function encryptAll(plain) {
  const { dk, dkRaw, np } = await createFileKey()
  const n = recordCount(plain.length)
  const parts = []
  for (let i = 0; i < n; i++) {
    parts.push(new Uint8Array(await encryptRecord(dk, np, i, plain.subarray(i * RECORD_SIZE, (i + 1) * RECORD_SIZE), i === n - 1)))
  }
  const ct = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) { ct.set(p, o); o += p.length }
  return { ct, dkRaw, np }
}
const okBody = (ct) => ({ ok: true, body: new ReadableStream({ start(c) { c.enqueue(ct); c.close() } }) })
const PRESIGNED = 'https://clipboard-share-locked.acc.r2.cloudflarestorage.com/room/id?X-Amz-Signature=x'
const noSleep = () => Promise.resolve()

describe('잠긴 파일 받기: 연결 실패는 같은 주소로 한 번만 더', () => {
  afterEach(() => vi.useRealTimers())

  const plain = new Uint8Array(RECORD_SIZE + 777).map((_, i) => (i * 11) % 253)
  let enc
  beforeAll(async () => { enc = await encryptAll(plain) }, 60000)

  it('한 번 끊겼다가 되면 그대로 푼다', async () => {
    const { ct, dkRaw, np } = enc
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(url)
      if (calls.length === 1) throw new TypeError('Failed to fetch')
      return okBody(ct)
    }
    const blob = await decryptInMemory({ url: PRESIGNED, size: plain.length, ctSize: ct.length, dkRaw, np, fetchImpl })
    expect(calls).toEqual([PRESIGNED, PRESIGNED])
    // 1MB를 항목별로 비교하면 CI에서 5초를 넘긴다 → 바이트 비교
    expect(Buffer.compare(Buffer.from(await blob.arrayBuffer()), Buffer.from(plain))).toBe(0)
  })

  it('계속 끊기면 두 번에서 멈춘다', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(withFetchRetry(f, { sleep: noSleep })(PRESIGNED)).rejects.toThrow('Failed to fetch')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('이미 한 번 다시 해 본 작업(retried)은 더 하지 않는다', async () => {
    const { ct, dkRaw, np } = enc
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(decryptInMemory({ url: PRESIGNED, size: plain.length, ctSize: ct.length, dkRaw, np, fetchImpl: f, retried: true })).rejects.toThrow()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('HTTP 오류(403 등)와 취소는 다시 하지 않는다', async () => {
    const f = vi.fn(async () => ({ ok: false, status: 403 }))
    expect((await withFetchRetry(f, { sleep: noSleep })(PRESIGNED)).status).toBe(403)
    expect(f).toHaveBeenCalledTimes(1)
    const ctrl = new AbortController(); ctrl.abort()
    const g = vi.fn(async () => { throw new Error('aborted') })
    await expect(withFetchRetry(g, { sleep: noSleep })(PRESIGNED, { signal: ctrl.signal })).rejects.toThrow('aborted')
    expect(g).toHaveBeenCalledTimes(1)
  })
})

describe('서비스워커: R2 직접 받기 네트워크 오류를 구분해 알린다', () => {
  it('fetch가 네트워크 오류면 LOCK_DOWNLOAD_NETWORK (탭이 한 번 더 시도)', async () => {
    const src = readFileSync(fileURLToPath(new URL('../../public/sw.js', import.meta.url)), 'utf-8')
    const listeners = {}
    const sent = []
    const client = { postMessage: (m) => sent.push(m) }
    const self = {
      addEventListener: (type, fn) => { listeners[type] = fn },
      clients: { claim: () => Promise.resolve(), get: async () => client },
      skipWaiting: () => {}
    }
    const realFetch = globalThis.fetch
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
    try {
      new Function('self', src)(self)
      const replies = []
      listeners.message({
        data: { type: 'LOCKED_REGISTER', token: 'tok12345', url: PRESIGNED, size: 10, ctSize: 26, dk: new Uint8Array(32), np: new Uint8Array(4), name: 'a.docx' },
        source: { id: 'c1' },
        ports: [{ postMessage: (m) => replies.push(m) }]
      })
      expect(replies[0]).toEqual({ ok: true })
      let responded
      listeners.fetch({ request: { url: 'https://x.test/__locked/tok12345', method: 'GET', mode: 'navigate' }, respondWith: (p) => { responded = p } })
      const res = await responded
      expect(res.status).toBe(502)
      await new Promise((r) => setTimeout(r, 0))
      expect(sent).toContainEqual({ type: 'LOCKED_PROGRESS', token: 'tok12345', error: 'LOCK_DOWNLOAD_NETWORK' })
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
