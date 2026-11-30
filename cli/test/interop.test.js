// @vitest-environment node
// 터미널이 잠근 결과를 웹 쪽 복호화 코드로 풀 수 있는지, 웹이 잠근 것을 터미널이 풀 수 있는지 확인한다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { DiskFile } from '../src/files.js'
import { lockedUploadCore } from '../../frontend/src/services/lockedUploadCore.js'
import { decryptToWriter } from '../../frontend/src/services/lockedStream.js'
import { deriveRoomLock, deriveRoomHashKey, newRoomSecret } from '../../frontend/src/utils/pairCrypto.js'
import {
  unwrapFileKey, unwrapFileKeyRaw, importRawKey, decryptName, createDecryptor, fromB64u, ctSize, CT_PART_SIZE, RECORD_SIZE
} from '../../frontend/src/utils/lockCrypto.js'
import { computeFingerprint, hmacFingerprint } from '../../frontend/src/utils/contentFingerprintCore.js'
import { makeFolderEp, makeFolderEr, resolveFolder } from '../../frontend/src/utils/privateFolder.js'
import { encryptText, decryptText } from '../../frontend/src/utils/privateText.js'
import { downloadTo, roomCrypto, contentHash } from '../src/transfer.js'
import { b64u } from '../../frontend/src/utils/lockCrypto.js'

let tmp
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-io-')) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); vi.unstubAllGlobals() })

const roomId = 'prv-g-0123456789abcdef01234567'

function fakeServer() {
  const parts = new Map()
  const calls = { create: [], complete: [] }
  return {
    calls, parts,
    api: {
      create: async (rid, p) => { calls.create.push(p); return { uploadId: 'u1', key: `${rid}/abc`, id: 'abc', partSize: CT_PART_SIZE, ctSize: ctSize(p.size) } },
      sign: async (rid, p) => ({ urls: p.partNumbers.map((n) => ({ partNumber: n, url: `fake://${n}` })) }),
      parts: async () => ({ parts: [] }),
      complete: async (rid, p) => { calls.complete.push(p); return { success: true, id: 'abc', locked: true, size: calls.create[0].size, ctSize: ctSize(calls.create[0].size) } },
      abort: async () => ({ success: true })
    },
    putPart: async (url, blob) => {
      const n = Number(url.slice('fake://'.length))
      parts.set(n, new Uint8Array(await blob.arrayBuffer()))
      return `"etag-${n}"`
    },
    ciphertext() {
      const list = [...parts.entries()].sort((a, b) => a[0] - b[0]).map(([, u]) => u)
      const out = new Uint8Array(list.reduce((s, u) => s + u.length, 0))
      let o = 0
      for (const u of list) { out.set(u, o); o += u.length }
      return out
    }
  }
}

async function roomKeys() {
  const secret = newRoomSecret()
  return { secret, lock: await deriveRoomLock(secret, roomId), hashKey: await deriveRoomHashKey(secret, roomId) }
}

async function upload(file, lock, extra = {}) {
  const srv = fakeServer()
  const res = await lockedUploadCore(roomId, file, lock, { api: srv.api, putPart: srv.putPart, ...extra })
  return { srv, res }
}

describe('터미널 업로드 → 웹 복호화', () => {
  it('작은 파일: 웹의 키 풀기·이름 풀기·복호기로 원본이 나온다', async () => {
    const { lock } = await roomKeys()
    const content = randomBytes(300000)
    const p = path.join(tmp, '문서 (1).bin')
    fs.writeFileSync(p, content)
    const file = await DiskFile.open(p)
    const { srv } = await upload(file, lock, { h: undefined })
    const meta = srv.calls.create[0].lock
    expect(srv.calls.create[0].size).toBe(content.length)
    // 서버에 가는 메타에는 평문 이름·열쇠가 없다
    expect(JSON.stringify(meta)).not.toContain('문서')
    expect(meta.vh).toBe(lock.vh)

    const dk = await unwrapFileKey(lock.encKey, meta.wk, meta.wkIv)
    expect(await decryptName(dk, meta.en, meta.enIv)).toBe('문서 (1).bin')
    const dec = createDecryptor(dk, fromB64u(meta.np), content.length)
    const plain = Buffer.concat(await dec.push(srv.ciphertext()))
    dec.finish()
    expect(plain.equals(content)).toBe(true)
  })

  it('파트 경계(64MiB)를 넘는 파일도 풀린다', async () => {
    const { lock } = await roomKeys()
    const size = 64 * RECORD_SIZE + 17
    const p = path.join(tmp, 'big.bin')
    const fh = fs.openSync(p, 'w')
    const block = randomBytes(RECORD_SIZE)
    for (let i = 0; i < 64; i++) fs.writeSync(fh, block)
    fs.writeSync(fh, Buffer.from('0123456789abcdefg'))
    fs.closeSync(fh)
    const file = await DiskFile.open(p)
    const { srv } = await upload(file, lock)
    expect(srv.parts.size).toBe(2)
    const meta = srv.calls.create[0].lock
    const dk = await unwrapFileKey(lock.encKey, meta.wk, meta.wkIv)
    const dec = createDecryptor(dk, fromB64u(meta.np), size)
    const chunks = await dec.push(srv.ciphertext())
    dec.finish()
    expect(Buffer.concat(chunks).equals(fs.readFileSync(p))).toBe(true)
  })

  it('h(지문)와 폴더 경로·루트 이름·텍스트도 웹과 같은 값으로 풀린다', async () => {
    const { secret, lock, hashKey } = await roomKeys()
    const content = randomBytes(10000)
    const p = path.join(tmp, 'a.bin')
    fs.writeFileSync(p, content)
    const disk = await DiskFile.open(p)
    // 웹은 Blob 으로 같은 계산을 한다
    const webH = await hmacFingerprint(hashKey, await computeFingerprint(new Blob([content])))
    expect(await contentHash(disk, hashKey)).toBe(webH)
    expect(webH).toMatch(/^[0-9a-f]{64}$/)
    // 방 비밀이 같으면 roomCrypto 도 같은 열쇠
    const ctx = await roomCrypto({ roomId, secret: b64u(secret) })
    expect(ctx.lock.vh).toBe(lock.vh)
    expect(await contentHash({ ...disk, path: 'x', slice: disk.slice.bind(disk), size: disk.size, lastModified: 1 }, ctx.hashKey)).toBe(webH)

    const ep = await makeFolderEp(lock.encKey, ['docs', 'sub'], 'docs')
    const er = await makeFolderEr(lock.encKey, 'docs')
    expect(er.length).toBeGreaterThanOrEqual(20)
    expect(await resolveFolder(lock.encKey, { id: 'F1', ep, status: 'live' })).toMatchObject({ id: 'F1', path: ['docs', 'sub'], root: 'docs', status: 'live' })
    // 다른 방 열쇠로는 풀리지 않는다
    const other = await deriveRoomLock(newRoomSecret(), roomId)
    expect(await resolveFolder(other.encKey, { id: 'F1', ep })).toBeUndefined()

    const enc = await encryptText(lock.encKey, roomId, '안녕 hello')
    expect(await decryptText(lock.encKey, roomId, enc)).toBe('안녕 hello')
    await expect(decryptText(lock.encKey, 'prv-g-ffffffffffffffffffffffff', enc)).rejects.toThrow()
  })
})

describe('웹 규격 암호문 → 터미널 받기', () => {
  async function webEncrypted(content) {
    const { lock } = await roomKeys()
    const srv = fakeServer()
    const p = path.join(tmp, 'src.bin')
    fs.writeFileSync(p, content)
    await lockedUploadCore(roomId, await DiskFile.open(p), lock, { api: srv.api, putPart: srv.putPart })
    const meta = srv.calls.create[0].lock
    const dkRaw = await unwrapFileKeyRaw(lock.encKey, meta.wk, meta.wkIv)
    return { ct: srv.ciphertext(), entry: { size: content.length, ctSize: ctSize(content.length), dkRaw, np: fromB64u(meta.np), name: '받은 파일.txt' } }
  }

  const stubFetch = (ct, { chunk = 7000 } = {}) => vi.stubGlobal('fetch', async () => new Response(new ReadableStream({
    start(c) { for (let i = 0; i < ct.length; i += chunk) c.enqueue(ct.slice(i, i + chunk)); c.close() }
  })))

  it('임시 파일에 쓰고 끝나면 이름을 바꿔 놓는다. 같은 이름이면 (1), (2)', async () => {
    const content = randomBytes(250000)
    const { ct, entry } = await webEncrypted(content)
    stubFetch(ct)
    const dir = path.join(tmp, 'out')
    const a = await downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: entry.name })
    const b = await downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: entry.name })
    const c = await downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: entry.name })
    expect([a, b, c].map((r) => path.basename(r.path))).toEqual(['받은 파일.txt', '받은 파일 (1).txt', '받은 파일 (2).txt'])
    for (const r of [a, b, c]) expect(fs.readFileSync(r.path).equals(content)).toBe(true)
    expect(fs.readdirSync(dir).filter((n) => n.endsWith('.part'))).toEqual([])
  })

  it('받다가 변조·잘림이 드러나면 임시 파일도 최종 파일도 남지 않는다', async () => {
    const content = randomBytes(RECORD_SIZE * 2 + 5)
    const { ct, entry } = await webEncrypted(content)
    const dir = path.join(tmp, 'out2')
    const bad = ct.slice(); bad[RECORD_SIZE + 100] ^= 1
    stubFetch(bad)
    await expect(downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: 'x.bin' })).rejects.toThrow()
    stubFetch(ct.slice(0, ct.length - 40))
    await expect(downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: 'x.bin' })).rejects.toThrow()
    expect(fs.readdirSync(dir)).toEqual([])
  })

  it('이름에 경로 문자가 있어도 폴더 밖으로 나가지 않는다', async () => {
    const content = randomBytes(1000)
    const { ct, entry } = await webEncrypted(content)
    stubFetch(ct)
    const dir = path.join(tmp, 'out3')
    const r = await downloadTo({ entry: { ...entry, url: 'x://a' }, dir, name: '../../evil.txt' })
    expect(path.dirname(r.path)).toBe(dir)
    expect(path.basename(r.path)).not.toContain('/')
  })
})

describe('decryptToWriter 직접', () => {
  it('큰 조각 하나로 와도 풀린다', async () => {
    const { lock } = await roomKeys()
    const content = randomBytes(RECORD_SIZE + 3)
    const srv = fakeServer()
    const p = path.join(tmp, 's.bin'); fs.writeFileSync(p, content)
    await lockedUploadCore(roomId, await DiskFile.open(p), lock, { api: srv.api, putPart: srv.putPart })
    const meta = srv.calls.create[0].lock
    const out = []
    await decryptToWriter({
      url: 'x', size: content.length, ctSize: ctSize(content.length),
      dkRaw: await unwrapFileKeyRaw(lock.encKey, meta.wk, meta.wkIv), np: fromB64u(meta.np),
      write: (c) => { out.push(c) },
      fetchImpl: async () => new Response(srv.ciphertext())
    })
    expect(Buffer.concat(out).equals(content)).toBe(true)
  })
})

