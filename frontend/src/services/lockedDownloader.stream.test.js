// @vitest-environment node
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { decryptToWriter, decryptInMemory } from './lockedDownloader.js'
import { createFileKey, encryptRecord, recordCount, RECORD_SIZE, ctSize as ctSizeOf } from '../utils/lockCrypto.js'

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
const fakeFetch = (ct, step) => async () => ({
  ok: true,
  body: new ReadableStream({
    start(c) { for (let i = 0; i < ct.length; i += step) c.enqueue(ct.subarray(i, i + step)); c.close() }
  })
})
const concat = (arr) => { const out = new Uint8Array(arr.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of arr) { out.set(p, o); o += p.length } return out }

vi.mock('../i18n/translate.js', () => ({ t: (k) => k }))
vi.mock('./r2Service.js', () => ({ r2Service: {} }))

describe('decryptToWriter', () => {
  const plain = new Uint8Array(RECORD_SIZE + 12345).map((_, i) => (i * 7) % 251)
  let enc
  beforeAll(async () => { enc = await encryptAll(plain) }, 60000)
  it('여러 레코드 경계에서 임의 조각 크기로 받아도 원본과 같다', async () => {
    const { ct, dkRaw, np } = enc
    for (const step of [40000, 700001, RECORD_SIZE + 16]) {
      const out = []
      await decryptToWriter({ url: 'u', size: plain.length, ctSize: ct.length, dkRaw, np, write: (p) => { out.push(p) }, fetchImpl: fakeFetch(ct, step) })
      expect(concat(out)).toEqual(plain)
    }
  }, 60000)
  it('변조되면 던진다', async () => {
    const { dkRaw, np } = enc
    const ct = enc.ct.slice()
    ct[5] ^= 1
    await expect(decryptToWriter({ url: 'u', size: plain.length, ctSize: ct.length, dkRaw, np, write: () => {}, fetchImpl: fakeFetch(ct, 100000) })).rejects.toThrow()
  })
  it('write 가 던지면 중단', async () => {
    const { ct, dkRaw, np } = enc
    await expect(decryptToWriter({ url: 'u', size: plain.length, ctSize: ct.length, dkRaw, np, write: () => { throw new Error('disk') }, fetchImpl: fakeFetch(ct, 100000) })).rejects.toThrow('disk')
  })
  it('decryptInMemory 는 같은 결과 + 500MB 제한 유지', async () => {
    const { ct, dkRaw, np } = enc
    const blob = await decryptInMemory({ url: 'u', size: plain.length, ctSize: ctSizeOf(plain.length), dkRaw, np, fetchImpl: fakeFetch(ct, 50000) })
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(plain)
    await expect(decryptInMemory({ url: 'u', size: 501 * 1024 * 1024, ctSize: 1, dkRaw, np })).rejects.toMatchObject({ code: 'LOCK_TOO_LARGE_FOR_DEVICE' })
  }, 30000)
})
