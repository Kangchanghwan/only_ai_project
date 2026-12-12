import { describe, it, expect } from 'vitest'
import { createEphemeral, encryptInvite, decryptInvite } from './groupInviteCrypto.js'

const BODY = { roomId: 'prv-g-abc', ticket: 'pv1.prv-g-abc.1.sig', k: 'SECRET_KEY_B64U', n: '우리 집' }

describe('groupInviteCrypto (ECDH P-256 + HKDF + AES-GCM)', () => {
  it('대상 공개키로 암호화하면 대상 개인키로만 풀린다', async () => {
    const target = await createEphemeral()
    const payload = await encryptInvite(target.pk, BODY, 'inv1')
    expect(Object.keys(payload).sort()).toEqual(['ct', 'epk', 'iv'])
    expect(await decryptInvite(target.privateKey, payload, 'inv1')).toEqual(BODY)
  })
  it('암호문에는 방 열쇠·입장권 문자열이 보이지 않는다', async () => {
    const target = await createEphemeral()
    const payload = await encryptInvite(target.pk, BODY, 'inv1')
    const all = JSON.stringify(payload)
    expect(all).not.toContain('SECRET_KEY')
    expect(all).not.toContain('pv1.')
  })
  it('다른 사람의 키, 다른 inviteId, 변조된 암호문은 null', async () => {
    const target = await createEphemeral()
    const other = await createEphemeral()
    const payload = await encryptInvite(target.pk, BODY, 'inv1')
    expect(await decryptInvite(other.privateKey, payload, 'inv1')).toBeNull()
    expect(await decryptInvite(target.privateKey, payload, 'inv2')).toBeNull()
    const bad = { ...payload, ct: payload.ct.slice(0, -2) + (payload.ct.endsWith('AA') ? 'BB' : 'AA') }
    expect(await decryptInvite(target.privateKey, bad, 'inv1')).toBeNull()
    expect(await decryptInvite(target.privateKey, {}, 'inv1')).toBeNull()
  })
  it('같은 내용도 매번 다른 암호문', async () => {
    const target = await createEphemeral()
    const a = await encryptInvite(target.pk, BODY, 'inv1')
    const b = await encryptInvite(target.pk, BODY, 'inv1')
    expect(a.ct).not.toBe(b.ct)
    expect(a.epk).not.toBe(b.epk)
  })
})
