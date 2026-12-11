// App.vue 에서 옮겨 온 "useGroupFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { computed } from 'vue'
import { scopeForPrivateRoom } from '../../composables/useShareScope'
import { useGroupRooms } from '../../composables/useGroupRooms'
import { useRoomNames } from '../../composables/useRoomNames'
import { trackEvent } from '../../utils/analytics'
import { socketService } from '../../services/socketService'
import { isValidIdentity, sameIdentity, identityName, animalEmoji } from '../../utils/identity'
import { t } from '../../i18n/translate'

import { subscribeRoomName } from '../../services/socketBridge'

export function useGroupFlow(ctx) {
  // 방 이름 바꾸기(방 전원 공유): 방 키로 암호화해 서버를 거쳐 전한다. 서버가 보내는 새 이름은 복호화에 실패하면 무시한다
  const roomNames = useRoomNames({ privateRooms: ctx.privateRooms, socket: ctx.socket })
  subscribeRoomName(socketService, (roomId, name) => roomNames.applyRemote(roomId, name))
  async function handleRenameRoom({ roomId, name }) {
    const result = await roomNames.renameRoom(roomId, name)
    if (result === 'ok') ctx.notification.showSuccess(t('roomList.renamed'))
    else ctx.notification.showError(t('roomList.renameFailed'))
  }
  async function handleLeaveRooms(ids) {
    for (const id of ids) await ctx.handlePrivateLeave(id)
  }

  const groupRooms = useGroupRooms({
    privateRooms: ctx.privateRooms,
    roomNames,
    socket: ctx.socket,
    notify: ctx.notification,
    track: trackEvent,
    t,
    getMyName: () => {
      const id = ctx.socket.myIdentity?.value
      return isValidIdentity(id) ? identityName(id, t) : ''
    },
    waitRegistered: ctx.waitSocketRegistered,
    getCodeSocket: () => socketService.getCodeAdapter?.() ?? null,
    isMobile: ctx.isMobile,
    getRoomDevices: (roomId) => ctx.socket.privateRoomDevices?.value?.[roomId] ?? null,
    getMySocketId: () => ctx.socket.mySocketId?.value ?? null,
    describeDevice: (d) => (isValidIdentity(d?.identity) ? `${animalEmoji(d.identity.animal)} ${identityName(d.identity, t)}` : ''),
    onAlreadyIn: (roomId) => ctx.shareScope.setScope(scopeForPrivateRoom(roomId)),
    onRoomReady: async (roomId) => {
      ctx.shareScope.setScope(scopeForPrivateRoom(roomId))
      ctx.textQueue.loadRooms([roomId])
      await ctx.fileManager.loadFilesFromRooms(ctx.allRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })
    }
  })

  const legacyRoom = computed(() => {
    const id = groupRooms.legacySheet.value?.roomId
    return id ? ctx.privateRooms.rooms.find((r) => r.roomId === id) || null : null
  })
  const legacyStatus = computed(() => legacyRoom.value?.status ?? '')
  const legacyPeerName = computed(() => (isValidIdentity(legacyRoom.value?.peer?.identity) ? identityName(legacyRoom.value.peer.identity, t) : ''))

  const deviceIsPeer = (d, peer) =>
    !!peer && (peer.socketId ? d.socketId === peer.socketId : sameIdentity(d.identity, peer.identity))

  /** 1:1 방 접속 기기 목록에서 상대 기기 찾기 (방에는 나와 상대뿐이므로 "내가 아닌 기기") */
  const findPeerDevice = (devs, peer) => {
    const me = ctx.socket.mySocketId?.value
    return devs.find((d) => (me ? d.socketId !== me : deviceIsPeer(d, peer))) || null
  }

  /** 상태가 그대로면 setStatus를 부르지 않는다 (불필요한 반응형 갱신 방지) */
  function setStatusIfChanged(room, status) {
    if (room.status !== status) ctx.privateRooms.setStatus(room.roomId, status)
  }

  Object.assign(ctx, {
    roomNames,
    handleRenameRoom,
    handleLeaveRooms,
    groupRooms,
    legacyStatus,
    legacyPeerName,
    findPeerDevice,
    setStatusIfChanged
  })
}
