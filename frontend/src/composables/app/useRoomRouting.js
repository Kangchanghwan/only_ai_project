// App.vue 에서 옮겨 온 "useRoomRouting" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { watch } from 'vue'
import { scopeForPrivateRoom } from '../room/useShareScope'
import { parseInvite } from '../../utils/groupInvite'
import { trackEvent } from '../../utils/analytics'
import { t } from '../../i18n/translate'
import { useQrArrival } from '../room/useQrArrival'
import { parseQrLink } from '../../utils/qrLink'

export function useRoomRouting(ctx) {
  // QR로 이미 있는 1:1 방을 연 휴대폰이 PC에게 "이 방 탭을 열어줘"라고 알린다.
  // 휴대폰이 막 방에 다시 들어가는 중이면 서버가 거절(비회원)하므로 1초 간격으로 몇 번 다시 보낸다.
  const ROOM_OPEN_RETRIES = 5
  async function notifyRoomOpen(roomId, toSocketId) {
    if (!roomId || !toSocketId || typeof ctx.socket.publishWithAck !== 'function') return
    for (let i = 0; i < ROOM_OPEN_RETRIES; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 1000))
      try {
        const res = await ctx.socket.publishWithAck({ type: 'room-open', roomId, to: toSocketId }, roomId)
        if (res?.success) return
      } catch { /* 소켓 미연결: 다시 시도 */ }
    }
  }

  // QR을 찍고 들어온 쪽: 같은 네트워크면 그대로, 다른 네트워크면 QR 증명을 붙여 연결 요청을 저절로 보낸다
  const qrArrival = useQrArrival({
    getIpDevices: () => ctx.socket.ipRoomDevices.value,
    getGlobalDevices: () => ctx.socket.globalRoomDevices.value,
    getMySocketId: () => ctx.socket.mySocketId?.value ?? null,
    getMyKey: ctx.myPresenceKey,
    getPairStates: () => ctx.pairFlow.pairStates.value,
    getSessions: () => ctx.pairFlow.sessions.value,
    getRoomIds: async () => {
      await ctx.privateRooms.hydrate()
      return ctx.privateRooms.rooms.filter((r) => r.status !== 'left').map((r) => r.roomId)
    },
    invite: (device, opts) => ctx.pairFlow.invite(device, opts),
    openRoom: (roomId) => ctx.shareScope.setScope(scopeForPrivateRoom(roomId)),
    // 같은 네트워크 QR: 저장값은 두고 이번 방문만 같은 네트워크 탭
    openSameNetwork: () => ctx.shareScope.setScope('ip', { remember: false }),
    notifyRoomOpen,
    notify: ctx.notification,
    t,
    track: trackEvent,
  })
  watch([() => ctx.socket.ipRoomDevices.value, () => ctx.socket.globalRoomDevices.value, () => ctx.socket.mySocketId?.value], () => qrArrival.update())
  // 끝난 세션은 곧바로 목록에서 치워지므로 바뀌는 즉시 본다
  watch(() => ctx.pairFlow.sessions.value, () => qrArrival.update(), { flush: 'sync' })
  function takeQrCode() {
    const h = window.__csQrCode
    window.__csQrCode = undefined
    const link = parseQrLink(h)
    if (link) qrArrival.start(link)
  }
  const onQrCodeEvent = () => takeQrCode()
  // 방 탭 QR: 지금 보고 있는 방의 꼬리표를 QR에 담는다
  watch(() => ctx.roomStore.activePrivateRoomId, (id) => ctx.qrHost.setRoom(id), { immediate: true })

  /** 방 탭 QR 스캔 결과: 그룹 초대·QR 링크면 기존 입장 흐름으로 잇는다 */
  function handleScanResult(text) {
    const raw = String(text || '')
    const at = raw.indexOf('#')
    const hash = at >= 0 ? raw.slice(at) : ''
    if (hash.startsWith('#/pv?')) {
      const inv = parseInvite(hash)
      if (inv) { ctx.groupRooms.acceptInvite(inv); return }
    }
    const link = hash ? parseQrLink(hash) : null
    if (link) { qrArrival.start(link); return }
    ctx.notification.showError(t('mobile.scanUnknown'))
  }

  /** 이미 열린 탭에서 주소의 # 뒤만 #/pv?... 로 바뀐 경우 (index.html이 옮겨 두고 이벤트로 알린다) */
  function onGroupInviteEvent() {
    const h = window.__csGroupInvite
    window.__csGroupInvite = undefined
    if (h) ctx.groupRooms.acceptInvite(parseInvite(h))
  }

  /**
   * 전체 공유 QR(?open=global)로 열렸으면 이번 방문만 전체 공유 탭으로 연다.
   * 저장하지 않으므로 새로고침하면 기억된 탭으로 돌아가고, 첫 전송 확인(publicGuard)도 그대로 거친다.
   */
  function applyGlobalQrArrival() {
    const params = new URLSearchParams(window.location.search)
    if (params.get('open') !== 'global') return
    ctx.shareScope.setScope('global', { remember: false })
    params.delete('open')
    const qs = params.toString()
    window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash)
    ctx.notification.showInfo(t('globalQr.arrived'))
    trackEvent('global_qr_arrive')
  }

  Object.assign(ctx, {
    qrArrival,
    takeQrCode,
    onQrCodeEvent,
    handleScanResult,
    onGroupInviteEvent,
    applyGlobalQrArrival
  })
}
