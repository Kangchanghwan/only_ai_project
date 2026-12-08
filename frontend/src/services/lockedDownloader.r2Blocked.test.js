// @vitest-environment node
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decryptInMemory, withLockedFallback } from './lockedDownloader.js'
import { createFileKey, encryptRecord, recordCount, RECORD_SIZE } from '../utils/lockCrypto.js'
import { isR2DirectBlocked, resetR2DirectBlocked } from '../utils/r2Reachability.js'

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
const PROXY = 'https://api.test/api/r2/locked/file/room/id?exp=1&sig=s'

describe('R2 직접 접속이 막힌 망에서 방(잠긴) 파일 받기', () => {
  beforeEach(() => resetR2DirectBlocked())
  afterEach(() => { resetR2DirectBlocked(); vi.restoreAllMocks() })

  const plain = new Uint8Array(RECORD_SIZE + 777).map((_, i) => (i * 11) % 253)
  let enc
  beforeAll(async () => { enc = await encryptAll(plain) }, 60000)

  it('presigned가 네트워크 오류면 플래그를 켜고 우리 도메인 경로로 받아 그대로 푼다 (수정·메모리 받기 경로)', async () => {
    const { ct, dkRaw, np } = enc
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(url)
      if (url === PRESIGNED) throw new TypeError('Failed to fetch')
      return okBody(ct)
    }
    const blob = await decryptInMemory({ url: PRESIGNED, fallbackUrl: PROXY, size: plain.length, ctSize: ct.length, dkRaw, np, fetchImpl })
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(plain)
    expect(calls).toEqual([PRESIGNED, PROXY])
    expect(isR2DirectBlocked()).toBe(true)
  }, 60000)

  it('HTTP 오류(403 등)는 우회하지 않는다', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 403 }))
    const res = await withLockedFallback(fetchImpl, PROXY)(PRESIGNED)
    expect(res.status).toBe(403)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(isR2DirectBlocked()).toBe(false)
  })

  it('우회 경로가 없거나 이미 우회 경로면 원래 오류를 던진다', async () => {
    const fail = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(withLockedFallback(fail, null)(PRESIGNED)).rejects.toThrow('Failed to fetch')
    await expect(withLockedFallback(fail, PROXY)(PROXY)).rejects.toThrow('Failed to fetch')
    expect(fail).toHaveBeenCalledTimes(2)
    expect(isR2DirectBlocked()).toBe(false)
  })

  it('오프라인이면 차단으로 보지 않는다', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const fail = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(withLockedFallback(fail, PROXY)(PRESIGNED)).rejects.toThrow()
    expect(fail).toHaveBeenCalledTimes(1)
    expect(isR2DirectBlocked()).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('서비스워커: R2 직접 받기 네트워크 오류를 구분해 알린다', () => {
  it('fetch가 네트워크 오류면 LOCK_DOWNLOAD_NETWORK (탭이 우리 도메인 경로로 재시도)', async () => {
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
