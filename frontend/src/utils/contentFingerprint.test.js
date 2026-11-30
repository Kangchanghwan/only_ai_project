import { describe, it, expect } from 'vitest'
import { File as NodeFile } from 'node:buffer'
import { computeFingerprint, hmacFingerprint, FP_CHUNK } from './contentFingerprintCore'
import { roomHashOf } from './contentFingerprint'
import { deriveRoomHashKey, newRoomSecret } from './pairCrypto'

const mk = (bytes) => new NodeFile([bytes], 'x.bin')
const filled = (n, v = 7) => new Uint8Array(n).fill(v)

describe('내용 지문', () => {
  it('같은 내용은 같은 값, 64자 hex', async () => {
    const a = await computeFingerprint(mk(filled(1000)))
    const b = await computeFingerprint(mk(filled(1000)))
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
  })
  it('1바이트 다르면 다른 값', async () => {
    const x = filled(1000)
    const y = filled(1000)
    y[999] = 8
    expect(await computeFingerprint(mk(x))).not.toBe(await computeFingerprint(mk(y)))
  })
  it('크기만 다른(0 패딩) 파일도 다른 값', async () => {
    expect(await computeFingerprint(mk(filled(10, 0)))).not.toBe(await computeFingerprint(mk(filled(11, 0))))
  })
  it('8MB 경계: 8MB, 8MB+1 은 각각 안정적이고 서로 다르다', async () => {
    const e = await computeFingerprint(mk(filled(FP_CHUNK)))
    const e1 = await computeFingerprint(mk(filled(FP_CHUNK + 1)))
    expect(e).toBe(await computeFingerprint(mk(filled(FP_CHUNK))))
    expect(e1).toBe(await computeFingerprint(mk(filled(FP_CHUNK + 1))))
    expect(e).not.toBe(e1)
    const z = filled(FP_CHUNK + 1)
    z[FP_CHUNK] = 9 // 두 번째 조각의 1바이트
    expect(await computeFingerprint(mk(z))).not.toBe(e1)
  })
  it('0바이트 파일도 정의된 값', async () => {
    const a = await computeFingerprint(mk(new Uint8Array(0)))
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).toBe(await computeFingerprint(mk(new Uint8Array(0))))
  })
})

describe('방 열쇠 HMAC', () => {
  it('같은 방 비밀이면 구성원 모두 같은 값, 다른 방이면 다른 값, 지문과도 다르다', async () => {
    const secret = newRoomSecret()
    const fp = await computeFingerprint(mk(filled(50)))
    const k1 = await deriveRoomHashKey(secret, 'prv-room-1')
    const k2 = await deriveRoomHashKey(new Uint8Array(secret), 'prv-room-1') // 다른 구성원(같은 비밀)
    const other = await deriveRoomHashKey(secret, 'prv-room-2')
    const h1 = await hmacFingerprint(k1, fp)
    expect(h1).toMatch(/^[0-9a-f]{64}$/)
    expect(await hmacFingerprint(k2, fp)).toBe(h1)
    expect(await hmacFingerprint(other, fp)).not.toBe(h1)
    expect(h1).not.toBe(fp)
  })
  it('roomHashOf: global 은 null, prv 열쇠 없으면 null(평문 지문을 보내지 않는다), ip 는 지문 그대로', async () => {
    const f = mk(filled(20))
    expect(await roomHashOf(f, { kind: 'global' })).toBeNull()
    expect(await roomHashOf(f, { kind: 'prv', hashKey: null })).toBeNull()
    const fp = await computeFingerprint(f)
    expect(await roomHashOf(f, { kind: 'ip' })).toBe(fp)
    const key = await deriveRoomHashKey(newRoomSecret(), 'prv-x')
    const h = await roomHashOf(f, { kind: 'prv', hashKey: key })
    expect(h).toBe(await hmacFingerprint(key, fp))
  })
})
