// App.vue 에서 옮겨 온 "useConnection" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { computed, onUnmounted } from 'vue'
import { reportError } from '../../utils/userErrors.js'
import { useArrivalBadge } from '../ui/useArrivalBadge'
import { useUnreadStore } from '../../stores/unread'
import { useNextTimeHint, pickPairTarget } from '../devices/useNextTimeHint'
import { socketService } from '../../services/socketService'
import { setInitialListScope } from '../../services/initialLists'
import { isValidIdentity, identityName } from '../../utils/identity'
import { t } from '../../i18n/translate'
import { subscribeReconnected, subscribeIpRoomChanged } from '../../services/socketBridge'

/** 첫 연결이 실패하면 알리기 전에 조용히 다시 해 보는 간격 */
export const CONNECT_RETRY_DELAYS_MS = [1000, 3000]
/** 처음부터 이만큼 지났으면 더 해 보지 않고 실패를 알린다 */
export const CONNECT_GIVE_UP_MS = 15000

export function useConnection(ctx) {
  // 접속할 때 지금 보고 있는 방의 첫 파일 목록을 같이 받는다
  setInitialListScope(() => ctx.shareScope?.scope.value)

  // ========================================
  // 재연결 콜백 등록
  // ========================================

  const offReconnected = subscribeReconnected(ctx.socket, ({ recovered = false } = {}) => {
    // 재접속 후 처음 받는 목록은 초기 목록으로 취급해 토스트를 띄우지 않는다
    ctx.presence.markInitial()
    console.log('[App] 재연결 완료')
    ctx.roomManager.setRooms({
      globalRoomId: ctx.socket.globalRoomId.value,
      ipRoomId: ctx.socket.ipRoomId.value
    })
    // 폴더 공유 중이면 공유자 등록을 다시 보낸다 (서버가 재시작했거나 소켓이 새로 만들어졌을 수 있다)
    ctx.folderShare.onReconnected()

    if (recovered) {
      // 연결 복구: 방 입장·못 받은 메시지는 서버가 이미 되살렸다. 목록·텍스트·방 입장을 다시 묻는 왕복을 모두 건너뛴다
      for (const r of ctx.privateRooms.rooms) if (r.status === 'connecting') ctx.privateRooms.setStatus(r.roomId, 'offline')
      ctx.syncPrivateStatuses()
      ctx.notification.showSuccess(t('notification.reconnected'))
      return
    }

    // 기존 이벤트 리스너 정리 후 재설정
    if (ctx.cleanupUserLeft) ctx.cleanupUserLeft()
    if (ctx.cleanupOnMessage) ctx.cleanupOnMessage()
    ctx.setupSocketListeners()

    // 파일 목록 다시 로드
    // 이제 들어 있지 않은 방(와이파이가 바뀐 경우의 이전 방)의 글만 비운다
    const mine = new Set([...ctx.allRoomIds.value, ...(ctx.privateRooms?.rooms || []).map((r) => r.roomId)])
    for (const x of [...ctx.textShare.sharedTexts.value]) if (!mine.has(x.roomId)) ctx.textShare.removeText(x.id)
    ctx.fileManager.loadFilesFromRooms(ctx.listRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })
    // 보관 중인 텍스트를 다시 받아 textId로 합친다
    ctx.textQueue.loadRooms(ctx.allRoomIds.value, { reconcile: true })
    // 1:1 방은 서버가 소켓별로 입장을 기억하므로 입장권으로 다시 들어간다 (끝나면 파일 목록도 다시 불러온다)
    ctx.rejoinPrivateRooms()
    ctx.push.sync()

    ctx.notification.showSuccess(t('notification.reconnected'))
  })

  // 복구된 연결에서 같은 네트워크 방이 바뀌면(와이파이 전환 등) 새 방 기준으로 목록·접속 기기를 다시 맞춘다
  const offIpRoomChanged = subscribeIpRoomChanged(ctx.socket, () => {
    ctx.presence.markInitial()
    ctx.roomManager.setRooms({
      globalRoomId: ctx.socket.globalRoomId.value,
      ipRoomId: ctx.socket.ipRoomId.value
    })
    ctx.textShare.clearAllTexts()
    ctx.fileManager.loadFilesFromRooms(ctx.listRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })
    ctx.textQueue.loadRooms(ctx.allRoomIds.value)
  })

  // ========================================
  // 룸 관리 및 소켓 통신
  // ========================================

  /**
   * 공유 룸에 연결하고 관련 이벤트 리스너를 설정합니다.
   */
  let hasConnectedOnce = false
  async function connectOnce() {
    // 기존 연결 및 리스너 정리
    if (ctx.socket.isConnected.value) {
      ctx.socket.disconnect()
    }
    if (ctx.cleanupUserLeft) ctx.cleanupUserLeft()
    if (ctx.cleanupOnMessage) ctx.cleanupOnMessage()
    ctx.fileManager.clearFiles()
    ctx.textShare.clearAllTexts()

    // 소켓 연결 (자동으로 전체 공유 룸 + IP 격리 룸에 입장)
    const { globalRoomId, ipRoomId } = await ctx.socket.connect()

    ctx.roomManager.setRooms({ globalRoomId, ipRoomId })
    // 파일 로딩을 백그라운드에서 실행: 지금 보는 방만 최신 FILE_PAGE_SIZE개 (나머지는 "더 보기", 다른 방은 옮겨 갈 때)
    ctx.fileManager.loadFilesFromRooms(ctx.listRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })
    // 내가 없는 동안 보관된 텍스트를 받는다 (1:1 방은 다시 입장한 뒤 불러온다)
    const textsGeneration = ++ctx.initialTextsGeneration
    ctx.initialTextsLoading.value = true
    const releaseTexts = () => { if (textsGeneration === ctx.initialTextsGeneration) ctx.initialTextsLoading.value = false }
    // 응답이 늦어도 목록을 계속 가리지 않도록 기다리는 시간에 상한을 둔다
    const textsTimer = setTimeout(releaseTexts, ctx.INITIAL_TEXTS_WAIT_MS)
    Promise.resolve(ctx.textQueue.loadRooms(ctx.roomManager.roomIds.value)).catch(() => {}).finally(() => { clearTimeout(textsTimer); releaseTexts() })
    // 정상적인 첫 연결은 알리지 않는다. 한 번 연결된 뒤 다시 연결될 때만 알린다
    if (hasConnectedOnce) ctx.notification.showSuccess(t('notification.connected'))
    hasConnectedOnce = true
    // 저장된 1:1 방에 입장권으로 다시 들어간다 (백그라운드)
    ctx.rejoinPrivateRooms()
    // 도착 알림을 켜 둔 기기는 구독을 서버에 다시 맞춘다 (꺼져 있으면 아무 일도 없다)
    ctx.push.sync()

    // 새 이벤트 리스너 설정
    ctx.setupSocketListeners()

    // P2P 연결 사전 점검 (화면 변화 없음, 실패해도 무영향, 내부에서 예외를 모두 처리)
    // (무거운 모듈이라 시작 번들에 넣지 않고 연결된 뒤에 불러온다)
    import('../../services/p2pProbe').then((m) => m.startP2pProbe(socketService)).catch(() => {})
  }

  let connecting = null
  /** 연결하는 중에 또 부르면 같은 연결을 함께 기다린다 (소켓이 둘이 되지 않게) */
  function connectToRoom() {
    connecting ??= connectWithRetry().finally(() => { connecting = null })
    return connecting
  }

  async function connectWithRetry() {
    const startedAt = Date.now()
    ctx.isConnecting.value = true
    ctx.connectFailed.value = false
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return await connectOnce()
        } catch (error) {
          console.error('[App] 연결 실패:', error)
          // 실패한 소켓을 끊어 둔다: 뒤늦게 혼자 붙으면 기기 목록에만 있고 아무것도 못 보내는 상태가 된다
          ctx.socket.disconnect()
          ctx.roomManager.leaveRoom()
          if (attempt >= CONNECT_RETRY_DELAYS_MS.length || Date.now() - startedAt >= CONNECT_GIVE_UP_MS) {
            ctx.connectFailed.value = true
            reportError('connect', error)
            ctx.notification.showError(t('errors.connectUser'))
            return
          }
          await new Promise((r) => setTimeout(r, CONNECT_RETRY_DELAYS_MS[attempt]))
        }
      }
    } finally {
      ctx.isConnecting.value = false
    }
  }

  /** 연결하지 못한 채로 인터넷이 돌아오거나 화면으로 돌아오면 다시 연결한다 */
  function retryIfFailed() {
    if (ctx.connectFailed.value && document.visibilityState !== 'hidden') connectToRoom()
  }
  window.addEventListener('online', retryIfFailed)
  document.addEventListener('visibilitychange', retryIfFailed)
  onUnmounted(() => {
    window.removeEventListener('online', retryIfFailed)
    document.removeEventListener('visibilitychange', retryIfFailed)
  })

  // 탭이 뒤에 있을 때 도착 표시 (제목 숫자·파비콘 점·선택 알림)
  const unreadStore = useUnreadStore() // 새 항목 수 (stores/unread.js)
  const arrival = useArrivalBadge({ getMySocketId: () => ctx.socket.mySocketId?.value, isMobile: ctx.isMobile })
  // 여러 파일 받기 시트가 열려 있으면 안내를 띄우지 않는다 (시트 버튼을 가린다)
  const nextTime = useNextTimeHint({
    isBlocked: () => arrival.promptVisible.value || !!ctx.multiDownload.sheet.value,
    // 같은 네트워크에서 상대가 정확히 1대이고 아직 방이 없을 때만 '방으로 연결' 힌트
    getPairTarget: (scope) => (ctx.pairFlow.enabled ? pickPairTarget({
      scope,
      devices: ctx.socket.ipRoomDevices.value,
      mySocketId: ctx.socket.mySocketId?.value ?? null,
      pairStates: ctx.pairFlow.pairStates.value,
      rooms: ctx.privateRooms.rooms,
      busy: !!(ctx.pairFlow.incoming.value || ctx.pairFlow.respondedWaiting.value || ctx.pairFlow.confirming.value),
    }) : null),
    onPair: (device) => ctx.pairFlow.invite(device), // 기기 카드 '연결'과 같은 초대 흐름
  })
  const nextTimePeerName = computed(() => {
    const id = nextTime.peer.value?.identity
    return isValidIdentity(id) ? identityName(id, t) : t('pair.unknownDevice')
  })

  Object.assign(ctx, {
    offReconnected,
    offIpRoomChanged,
    connectToRoom,
    unreadStore,
    arrival,
    nextTime
  })
}
