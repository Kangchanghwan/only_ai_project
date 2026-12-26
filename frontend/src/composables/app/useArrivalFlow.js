// App.vue 에서 옮겨 온 "useArrivalFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { watch } from 'vue'
import { roomDisplayName } from '../../utils/roomDisplayName'
import { scopeForPrivateRoom } from '../room/useShareScope'
import { isGroupRoomId } from '../../utils/groupRoom'
import { applyFileMessage } from '../../utils/applyFileMessage'
import { hasEncFolder, resolveFolderMessage } from '../../utils/privateFolder'
import { trackEvent } from '../../utils/analytics'
import { useReceived } from '../items/useReceived'
import { socketService } from '../../services/socketService'
import { attachSocketBridge, subscribeUserLeft, subscribeFileReceived } from '../../services/socketBridge'
import { usePush } from '../ui/usePush'
import { isValidIdentity, identityName } from '../../utils/identity'
import { t } from '../../i18n/translate'

export function useArrivalFlow(ctx) {
  // 도착 알림(Web Push): 비공개 방이 바뀌면 서버에 묶음을 다시 맞춘다
  const push = usePush()
  watch(
    () => ctx.privateRooms.rooms.filter((r) => r.status !== 'left' && r.ticket).map((r) => `${r.roomId}:${r.ticket}`).join('|'),
    () => push.syncSoon()
  )

  /** 알림을 눌러 들어왔을 때: 그 방의 탭으로 옮긴다. 방 ID는 분석 이벤트에 넣지 않는다 */
  async function handlePushTarget(target) {
    if (typeof target !== 'string') return
    if (target === 'ip') {
      ctx.shareScope.setScope('ip')
      trackEvent('push_open', { target_kind: 'ip' })
    } else if (/^prv-(?:g-)?[0-9a-f]{24}$/.test(target)) {
      await ctx.privateRooms.hydrate()
      if (ctx.privateRooms.has(target)) ctx.shareScope.setScope(scopeForPrivateRoom(target))
      trackEvent('push_open', { target_kind: 'prv' })
    }
  }

  /** 서비스워커가 알림 클릭 때 맡겨 둔 target을 받아 온다 (창이 닫혀 있다가 열린 경우) */
  function askPushTarget() {
    const controller = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null
    if (!controller) return Promise.resolve(null)
    return new Promise((resolve) => {
      const channel = new MessageChannel()
      const timer = setTimeout(() => resolve(null), 1500)
      channel.port1.onmessage = (event) => {
        clearTimeout(timer)
        resolve(event.data?.target ?? null)
      }
      try {
        controller.postMessage({ type: 'GET_PUSH_TARGET' }, [channel.port2])
      } catch {
        clearTimeout(timer)
        resolve(null)
      }
    })
  }

  /** 창이 이미 열려 있을 때 알림을 누르면 서비스워커가 PUSH_OPEN을 보낸다 */
  function onServiceWorkerMessage(event) {
    if (event.data?.type === 'PUSH_OPEN') handlePushTarget(event.data.target)
  }

  /**
   * 받은 텍스트를 목록에 넣는다. 1:1 방은 암호문(enc)만 오며 평문 content는 쓰지 않는다.
   * 잠긴 텍스트는 이 범위 비밀번호를 확인한 기기에서만 풀린다. 같은 textId(내가 보낸 것의 되돌아옴 포함)는 한 번만.
   */
  /**
   * 알림에 붙일 "어디": 같은 네트워크 / 전체 공유 / '방 이름' (예전 1:1 방은 '○○와 쓰는 방').
   * 토스트는 지금 보고 있는 탭과 상관없이 뜨므로 항상 붙인다.
   */
  function roomWhere(roomId) {
    if (roomId && roomId === ctx.roomManager.globalRoomId.value) return t('shareScope.global')
    const r = roomId ? ctx.privateRooms.rooms.find((x) => x.roomId === roomId) : null
    if (!r) return t('shareScope.ip')
    if (isGroupRoomId(r.roomId)) return `'${roomDisplayName(ctx.privateRooms.rooms, r.roomId, t('group.unnamed'))}'`
    const peer = isValidIdentity(r.peer?.identity) ? identityName(r.peer.identity, t) : t('pair.unknownDevice')
    return `'${t('pair.tabTitle', { name: peer })}'`
  }

  async function receiveText(message) {
    const added = await ctx.textQueue.ingest(message)
    if (!added) return
    ctx.notification.showInfo(t('inRoom.textArrived', { where: roomWhere(message.roomId) }))
    ctx.arrival.onArrival({ kind: 'text', count: 1, sender: message.sender })
  }

  /**
   * 소켓 이벤트 리스너를 설정합니다.
   */
  function setupSocketListeners() {
    // 소켓 메시지 진입점은 services/socketBridge.js 한 곳: 방 검사·새 항목 세기를 거친 뒤 종류별로 여기로 온다
    ctx.cleanupOnMessage = attachSocketBridge({
      socket: ctx.socket,
      isMyRoom: ctx.isMyRoom,
      unread: ctx.unreadStore,
      handlers: {
        'private-left': ctx.handlePrivateLeftMessage,
        // 폴더 공유 상태(실시간/오프라인): folderId로 파일을 찾으므로 roomId 검사 전에 처리한다
        'folder-status': (message) => { applyFileMessage(message, ctx.fileManager) },
        'room-open': (message) => {
          // QR을 찍은 휴대폰이 우리 1:1 방을 열었다: 나에게 온 것이면 PC도 그 방 탭으로 옮긴다
          if (message.to && message.to === ctx.socket.mySocketId?.value && ctx.privateRooms.has(message.roomId)) {
            ctx.shareScope.setScope(scopeForPrivateRoom(message.roomId))
          }
        },
        'file-uploaded': (message) => {
          if (hasEncFolder(message)) {
            // 그룹·1:1 방 폴더 공유: 암호화된 경로를 방 열쇠로 푼 뒤(못 풀면 낱개 파일로) 같은 경로로 처리한다
            resolveFolderMessage(message, (rid) => ctx.privateRooms.lockFor(rid)?.encKey || null).then(handleFileMessage).catch(() => {})
            return
          }
          handleFileMessage(message)
        },
        default: (message) => handleFileMessage(message)
      }
    })

    function handleFileMessage(message) {
      if (message.type === 'file-uploaded' || message.type === 'file-deleted' || message.type === 'files-cleared') {
        // 메시지에 담긴 정보만으로 로컬 목록을 갱신한다 — 업로드마다 전체 목록을 재조회하지 않는다.
        // 정보가 부족한 구버전 메시지('reload')일 때만 기존처럼 재조회한다.
        const action = applyFileMessage(message, ctx.fileManager)
        if (action === 'added') {
          ctx.notification.showInfo(t('inRoom.fileArrived', { where: roomWhere(message.roomId) }))
          if (message.type === 'file-uploaded') ctx.arrival.onArrival({ kind: 'file', count: Array.isArray(message.files) ? message.files.length || 1 : 1, sender: message.sender })
        } else if (action === 'reload' && ctx.roomManager.roomIds.value.length > 0) {
          ctx.notification.showInfo(t('inRoom.fileArrived', { where: roomWhere(message.roomId) }))
          ctx.fileManager.loadFilesFromRooms(ctx.roomManager.roomIds.value)
        }
      } else if (message.type === 'text-shared') {
        receiveText(message)
      } else if (message.type === 'text-removed') {
        // 다른 방의 텍스트를 지우는 메시지는 무시한다
        const target = ctx.textShare.sharedTexts.value.find((x) => x.id === message.textId)
        if (target && target.roomId === message.roomId) ctx.textShare.removeText(message.textId)
      } else if (message.type === 'texts-cleared') {
        ctx.textShare.clearTextsForRoom(message.roomId)
        ctx.notification.showInfo(t('inRoom.textsCleared', { where: roomWhere(message.roomId) }))
      }
    }

    // 내가 보낸 파일을 누가 받았는지: 이 화면에만 두고 알림은 띄우지 않는다
    ctx.cleanupFileReceived?.()
    ctx.cleanupFileReceived = subscribeFileReceived(socketService, (p) => { if (ctx.isMyRoom(p?.roomId)) useReceived().add(p) })

    // 인원수만 갱신한다. 예전 "현재 N명이 룸에 있습니다" 토스트는 어느 방인지 알 수 없고, 전체 공유에서는
    // 모르는 사람이 나갈 때마다 떠서 없앴다. 나감은 방 이름을 붙인 presence 토스트가 알린다
    ctx.cleanupUserLeft = subscribeUserLeft(ctx.socket)
  }

  Object.assign(ctx, {
    push,
    handlePushTarget,
    askPushTarget,
    onServiceWorkerMessage,
    setupSocketListeners
  })
}
