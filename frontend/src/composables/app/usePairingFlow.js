// App.vue 에서 옮겨 온 "usePairingFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { computed, watch } from 'vue'
import { privateRoomIdOfScope, scopeForPrivateRoom } from '../room/useShareScope'
import { usePairFlow } from '../devices/usePairFlow'
import { trackEvent } from '../../utils/analytics'
import { socketService } from '../../services/socketService'
import { presenceKey } from '../../utils/roomPresence'
import { isValidIdentity, identityName } from '../../utils/identity'
import { t } from '../../i18n/translate'
import { useQrHost } from '../room/useQrHost'

export function usePairingFlow(ctx) {
  // 룸별 목록 페이지 크기. 백엔드가 최신순으로 정렬해 주므로 첫 페이지가 곧 최신 파일들이다.
  // 10개였을 때는 R2 이름순 첫 10개만 보여 방금 올린 파일이 "더 보기" 뒤에 숨는 문제가 있었다.
  const FILE_PAGE_SIZE = 50

  /** 목록 조회 대상: ip/global + 내가 들어가 있는 1:1 비공개 방 */
  const allRoomIds = computed(() => [
    ...ctx.roomManager.roomIds.value,
    // 아직 입장권으로 다시 들어가지 못한 방('connecting')은 토큰이 없어 조회하지 않는다
    ...ctx.privateRooms.rooms.filter((r) => r.status !== 'connecting').map((r) => r.roomId)
  ])

  /**
   * 시작·재접속 때 목록(REST)을 받을 방: 지금 보고 있는 방 하나. 다른 방은 그 방으로 옮겨 갈 때 받는다(ensureRoomLoaded).
   * 방 목록의 새 글 표시·배지·도착 알림은 목록이 아니라 소켓 메시지(socketBridge → unread 저장소)와 텍스트 보관함에 기대므로 영향이 없다.
   */
  const listRoomIds = computed(() => {
    const id = ctx.roomManager.roomIdForScope(ctx.shareScope.scope.value)
    if (!id) return []
    const priv = ctx.privateRooms.rooms.find((r) => r.roomId === id)
    return priv && priv.status === 'connecting' ? [] : [id]
  })
  // 방(탭)을 옮기면 그 방 목록을 아직 안 받았을 때만 받는다
  watch(() => listRoomIds.value[0], (id) => {
    if (id) Promise.resolve(ctx.fileManager.ensureRoomLoaded?.(id, { limit: FILE_PAGE_SIZE })).catch(() => {})
  })

  /** 메시지의 roomId가 내가 들어간 방(ip, global, 내 비공개 방)인지 */
  const isMyRoom = (roomId) =>
    !!roomId && (ctx.roomManager.roomIds.value.includes(roomId) || ctx.privateRooms.has(roomId))

  /** socketService.publishMessage의 target: 'ip' | 'global' | 비공개 roomId */
  const publishTargetForScope = (scope) => privateRoomIdOfScope(scope) ?? scope
  function publishTargetForRoom(roomId) {
    if (ctx.privateRooms.has(roomId)) return roomId
    return roomId === ctx.roomManager.globalRoomId.value ? 'global' : 'ip'
  }

  // 1:1 연결 흐름 (요청/확인 시트, 완료 처리). 소켓 어댑터가 없는 환경(테스트)에서는 비활성
  // 빈 화면 QR 연결: PC는 QR에 담을 회차를 만들고 QR로 온 요청을 확인한다 (서버에는 아무것도 등록하지 않는다)
  const myPresenceKey = () => (isValidIdentity(ctx.socket.myIdentity?.value) ? presenceKey({ identity: ctx.socket.myIdentity.value }) : null)
  const qrHost = useQrHost({ getSocketId: () => ctx.socket.mySocketId?.value ?? null, getIdentityKey: myPresenceKey })
  const pairFlow = usePairFlow({
    adapter: socketService.getPairAdapter?.() ?? null,
    qrVerify: (p) => qrHost.verify(p),
    privateRooms: ctx.privateRooms,
    notify: ctx.notification,
    track: trackEvent,
    t,
    leaveRoom: (roomId) => ctx.socket.leavePrivate?.(roomId),
    getMyName: () => {
      const id = ctx.socket.myIdentity?.value
      return isValidIdentity(id) ? identityName(id, t) : ''
    },
    getRoomDeviceCount: (roomId) => {
      const devs = ctx.socket.privateRoomDevices?.value?.[roomId]
      return Array.isArray(devs) ? devs.length : null
    },
    getRoomDevices: (roomId) => ctx.socket.privateRoomDevices?.value?.[roomId] ?? null,
    getMySocketId: () => ctx.socket.mySocketId?.value ?? null,
    onRoomReady: async (roomId, peer, { fromMyQr = false } = {}) => {
      // 새 방 탭으로 자동 이동하고, 그 방의 파일 목록을 불러온다
      ctx.shareScope.setScope(scopeForPrivateRoom(roomId))
      await ctx.fileManager.loadFilesFromRooms(listRoomIds.value, { limit: FILE_PAGE_SIZE })
      // 내 QR·링크로 다른 네트워크 기기가 들어왔다: 수락 창에서 고른 글을 새 방에도 보낸다
      if (fromMyQr) await ctx.carryPicked?.(roomId, peer)
    }
  })
  // 받은 요청 시트: 요청 + (내가 수락해서 상대 확인을 기다리는 동안 같은 시트의 대기 문구). 옛 흐름의 그림 확인 시트가 뜨면 숨긴다
  const incomingSession = computed(() =>
    pairFlow.confirming.value ? null : pairFlow.incoming.value || pairFlow.respondedWaiting.value
  )

  // 그룹 방: 만들기·초대 QR·초대 링크로 들어오기(확인 시트를 거친다). 초대 링크/입장권/방 비밀은 분석 이벤트에 싣지 않는다
  async function waitSocketRegistered() {
    for (let i = 0; i < 150; i++) {
      if (ctx.socket.isConnected?.value && ctx.socket.mySocketId?.value) return true
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    return false
  }
  const isMobile = /iPhone|iPad|iPod|Android|Mobi/i.test(typeof navigator !== 'undefined' ? navigator.userAgent || '' : '')

  Object.assign(ctx, {
    FILE_PAGE_SIZE,
    allRoomIds,
    listRoomIds,
    isMyRoom,
    publishTargetForScope,
    publishTargetForRoom,
    myPresenceKey,
    qrHost,
    pairFlow,
    incomingSession,
    waitSocketRegistered,
    isMobile
  })
}
