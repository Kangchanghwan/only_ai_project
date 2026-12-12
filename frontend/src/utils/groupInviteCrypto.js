/**
 * 그룹 방 특정 기기 초대용 암호: 대상이 만든 임시 공개키(ECDH P-256)로 초대자가 입장 정보(방 열쇠·입장권)를 암호화한다.
 * 서버는 암호문(epk, iv, ct)만 전달하므로 방 열쇠를 평문으로 볼 수 없다.
 * - 대상: createEphemeral() → 공개키(pk)를 수락 응답에 싣는다 → 받은 암호문을 decryptInvite()로 푼다.
 * - 초대자: encryptInvite(pk, 내용, inviteId) → { epk, iv, ct }.
 * 키 유도: ECDH 비밀 → HKDF-SHA256(salt = inviteId, info 고정) → AES-GCM 256. inviteId를 추가 인증 데이터(AAD)로 묶는다.
 */
import { b64u, fromB64u } from './lockCrypto.js'

const INFO = new TextEncoder().encode('oap-group-invite-v1')
const enc = new TextEncoder()
const subtle = () => globalThis.crypto.subtle

async function deriveAesKey(privateKey, peerPubRaw, inviteId) {
  const peer = await subtle().importKey('raw', peerPubRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const bits = await subtle().deriveBits({ name: 'ECDH', public: peer }, privateKey, 256)
  const hk = await subtle().importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(inviteId), info: INFO }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** 일회용 키 쌍. pk = 공개키(raw, base64url) */
export async function createEphemeral() {
  const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
  const raw = new Uint8Array(await subtle().exportKey('raw', pair.publicKey))
  return { privateKey: pair.privateKey, pk: b64u(raw) }
}

/** @returns {Promise<{epk: string, iv: string, ct: string}>} */
export async function encryptInvite(targetPk, obj, inviteId) {
  const mine = await createEphemeral()
  const key = await deriveAesKey(mine.privateKey, fromB64u(targetPk), inviteId)
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(inviteId) }, key, enc.encode(JSON.stringify(obj))))
  return { epk: mine.pk, iv: b64u(iv), ct: b64u(ct) }
}

/** @returns {Promise<object|null>} 풀리지 않으면(키·inviteId 불일치, 변조) null */
export async function decryptInvite(privateKey, payload, inviteId) {
  try {
    const key = await deriveAesKey(privateKey, fromB64u(payload.epk), inviteId)
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64u(payload.iv), additionalData: enc.encode(inviteId) }, key, fromB64u(payload.ct))
    return JSON.parse(new TextDecoder().decode(pt))
  } catch {
    return null
  }
}
