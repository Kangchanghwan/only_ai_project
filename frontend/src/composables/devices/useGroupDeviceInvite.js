import { ref, computed } from 'vue'
import { createEphemeral, encryptInvite, decryptInvite } from '../../utils/groupInviteCrypto.js'
import { isGroupRoomId } from '../../utils/groupRoom.js'
import { sanitizeRoomName } from '../../utils/groupInvite.js'
import { b64u, fromB64u } from '../../utils/lockCrypto.js'
import { identityName, isValidIdentity } from '../../utils/identity.js'

/** 서버 오류 코드 → 안내 문구 */
export function groupInviteErrorText(code, t) {
  switch (code) {
    case 'ALREADY_IN': return t('groupInvite.errors.ALREADY_IN')
    case 'FULL': return t('group.full')
    case 'NOT_ALLOWED': return t('groupInvite.errors.NOT_ALLOWED')
    case 'DUPLICATE': return t('groupInvite.errors.DUPLICATE')
    case 'COOLDOWN': return t('pair.errors.COOLDOWN')
    case 'TOO_MANY': case 'TARGET_BUSY': return t('pair.errors.TOO_MANY')
    case 'TARGET_NOT_FOUND': return t('pair.errors.TARGET_NOT_FOUND')
    case 'RATE_LIMITED': return t('pair.errors.RATE_LIMITED')
    case 'TIMEOUT': return t('pair.errors.TIMEOUT')
    default: return t('groupInvite.errors.generic')
  }
}

/**
 * 그룹 방 특정 기기 초대 흐름 ("이 방에 초대"). 서버 이벤트: group:invite-device/respond/deliver/cancel,
 * group:invite-request/accepted/ended/payload.
 * 보안: 방 열쇠(비밀)·입장권은 대상이 수락할 때 보낸 임시 공개키로 초대자가 암호화해 서버가 그대로 전달만 한다(서버는 평문을 보지 못한다).
 * @param {{
 *   adapter: {emit: Function, on: Function, off?: Function}|null,
 *   privateRooms: object,
 *   socket: {invitePrivate: Function},
 *   notify: {showInfo: Function, showSuccess: Function, showError: Function},
 *   t: Function,
 *   runJoin: (p: {roomId: string, ticket: string, secret: Uint8Array, name: string}) => Promise<string>,
 *   onRoomReady?: (roomId: string) => void|Promise<void>,
 *   track?: Function
 * }} deps
 */
export function useGroupDeviceInvite({ adapter, privateRooms, socket, notify, t, runJoin, onRoomReady, track = () => {} }) {
  /** 내가 보낸 초대: socketId → { inviteId, roomId, state: 'pending'|'accepted', expiresAt, name } */
  const outgoing = ref({})
  /** 받은 초대 대기열: { inviteId, roomId, roomName, from, sameNetwork, expiresAt, state: 'asking'|'waiting' } */
  const incomingList = ref([])
  const keys = new Map() // inviteId → 대상(나)의 임시 개인키
  const safeTrack = (n, p) => { try { track(n, p) } catch { /* 측정 실패는 무시 */ } }

  const incoming = computed(() => incomingList.value[0] || null)
  const nameOfDevice = (d) => (d && isValidIdentity(d.identity) ? identityName(d.identity, t) : t('pair.unknownDevice'))

  /** 기기 행 상태 (OtherNetworkList): socketId → { state: 'pending'|'connecting', inviteId } */
  const states = computed(() => {
    const map = {}
    for (const [id, o] of Object.entries(outgoing.value)) map[id] = { state: o.state === 'accepted' ? 'connecting' : 'pending', inviteId: o.inviteId, roomId: o.roomId, expiresAt: o.expiresAt }
    return map
  })

  const idOf = (inviteId) => Object.keys(outgoing.value).find((k) => outgoing.value[k].inviteId === inviteId) || null
  const dropOut = (sid) => { const { [sid]: _g, ...rest } = outgoing.value; outgoing.value = rest }
  const dropIn = (inviteId) => { incomingList.value = incomingList.value.filter((x) => x.inviteId !== inviteId); keys.delete(inviteId) }

  /** 기기 행의 "이 방에 초대" */
  async function invite(device, roomId) {
    if (!adapter || !device?.socketId || !isGroupRoomId(roomId)) return { ok: false, code: 'FAILED' }
    if (outgoing.value[device.socketId]) return { ok: false, code: 'BUSY' }
    const room = privateRooms.rooms.find((r) => r.roomId === roomId)
    const name = sanitizeRoomName(room?.name || '', 20)
    outgoing.value = { ...outgoing.value, [device.socketId]: { inviteId: null, roomId, state: 'pending', expiresAt: null, name } }
    const res = await adapter.emit('group:invite-device', { roomId, targetSocketId: device.socketId, roomName: name })
    if (!res?.ok) {
      dropOut(device.socketId)
      notify.showError(groupInviteErrorText(res?.code, t))
      return res || { ok: false, code: 'FAILED' }
    }
    if (outgoing.value[device.socketId]) outgoing.value = { ...outgoing.value, [device.socketId]: { ...outgoing.value[device.socketId], inviteId: res.inviteId, expiresAt: res.expiresAt } }
    safeTrack('group_invite_device')
    return res
  }

  async function cancel(inviteId) {
    if (!adapter || !inviteId) return
    const sid = idOf(inviteId)
    if (sid) dropOut(sid)
    await adapter.emit('group:invite-cancel', { inviteId })
  }

  // === 초대자 쪽: 대상이 수락하면 입장 정보를 암호화해 보낸다 ===
  async function onAccepted({ inviteId, roomId, pk } = {}) {
    const sid = idOf(inviteId)
    if (!sid) return
    outgoing.value = { ...outgoing.value, [sid]: { ...outgoing.value[sid], state: 'accepted' } }
    try {
      const ticketRes = await socket.invitePrivate?.(roomId)
      const secret = await privateRooms.inviteSecretFor(roomId)
      if (!ticketRes?.ok || !secret) throw new Error('INVITE_FAILED')
      const room = privateRooms.rooms.find((r) => r.roomId === roomId)
      const body = { roomId, ticket: ticketRes.ticket, k: b64u(secret), n: sanitizeRoomName(room?.name || '', 20) }
      const payload = await encryptInvite(pk, body, inviteId)
      const res = await adapter.emit('group:invite-deliver', { inviteId, payload })
      if (!res?.ok) throw new Error(res?.code || 'DELIVER_FAILED')
      dropOut(sid)
    } catch {
      dropOut(sid)
      notify.showError(t('groupInvite.errors.generic'))
      adapter.emit('group:invite-cancel', { inviteId })
    }
  }

  // === 대상 쪽: 요청 받기 → 수락/거절 → 암호문 받아 입장 ===
  function onRequest(req) {
    if (!req || typeof req.inviteId !== 'string' || !isGroupRoomId(req.roomId)) return
    if (incomingList.value.some((x) => x.inviteId === req.inviteId)) return
    incomingList.value = [...incomingList.value, {
      inviteId: req.inviteId, roomId: req.roomId, roomName: sanitizeRoomName(req.roomName || '', 20), from: req.from || null,
      sameNetwork: !!req.sameNetwork, expiresAt: req.expiresAt || 0, state: 'asking'
    }]
    safeTrack('group_invite_incoming')
  }

  /** 받은 초대에 응답. accept=true면 임시 키를 만들어 공개키를 보내고 암호문을 기다린다 */
  async function respond(accept) {
    const cur = incoming.value
    if (!adapter || !cur || cur.state !== 'asking') return
    if (!accept) {
      dropIn(cur.inviteId)
      await adapter.emit('group:invite-respond', { inviteId: cur.inviteId, accept: false })
      return
    }
    const eph = await createEphemeral()
    keys.set(cur.inviteId, eph.privateKey)
    incomingList.value = incomingList.value.map((x) => (x.inviteId === cur.inviteId ? { ...x, state: 'waiting' } : x))
    const res = await adapter.emit('group:invite-respond', { inviteId: cur.inviteId, accept: true, pk: eph.pk })
    if (!res?.ok) {
      dropIn(cur.inviteId)
      notify.showError(t('groupInvite.errors.expired'))
    }
  }

  async function onPayload({ inviteId, roomId, payload } = {}) {
    const req = incomingList.value.find((x) => x.inviteId === inviteId)
    const key = keys.get(inviteId)
    if (!req || !key || req.roomId !== roomId) return
    const body = await decryptInvite(key, payload || {}, inviteId)
    dropIn(inviteId)
    let secret = null
    try { secret = fromB64u(body?.k || '') } catch { /* 아래에서 실패 처리 */ }
    const ticket = body?.ticket
    const ok = body && body.roomId === roomId && secret && secret.length === 32 && typeof ticket === 'string' && ticket.startsWith('pv1.') && ticket.split('.')[1] === roomId
    if (!ok) { notify.showError(t('groupInvite.errors.generic')); return }
    const result = await runJoin({ roomId, ticket, secret, name: sanitizeRoomName(body.n || req.roomName || '') })
    if (result === 'joined') await onRoomReady?.(roomId)
  }

  function onEnded({ inviteId, reason } = {}) {
    const sid = idOf(inviteId)
    if (sid) {
      const o = outgoing.value[sid]
      dropOut(sid)
      const text = reason === 'declined' ? t('groupInvite.ended.declined')
        : reason === 'expired' ? t('groupInvite.ended.expired')
        : reason === 'peer-left' ? t('groupInvite.ended.peerLeft')
        : ''
      if (text && o) notify.showInfo(text)
    }
    if (incomingList.value.some((x) => x.inviteId === inviteId)) {
      const waiting = incomingList.value.find((x) => x.inviteId === inviteId)?.state === 'waiting'
      dropIn(inviteId)
      if (reason === 'expired' || (waiting && reason !== 'cancelled')) notify.showInfo(t('groupInvite.ended.expired'))
    }
  }

  const offs = adapter ? [
    adapter.on('group:invite-request', onRequest),
    adapter.on('group:invite-accepted', onAccepted),
    adapter.on('group:invite-payload', onPayload),
    adapter.on('group:invite-ended', onEnded)
  ] : []

  function destroy() {
    for (const off of offs) { try { off?.() } catch { /* 이미 해제 */ } }
    keys.clear()
  }

  return { enabled: !!adapter, outgoing, incoming, states, invite, cancel, respond, destroy, nameOfDevice }
}
