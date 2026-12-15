// App.vue 에서 옮겨 온 "useGroupFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { computed } from 'vue'
import { scopeForPrivateRoom } from '../room/useShareScope'
import { useGroupRooms } from '../room/useGroupRooms'
import { useRoomNames } from '../room/useRoomNames'
import { useGroupDeviceInvite } from '../devices/useGroupDeviceInvite'
import { trackEvent } from '../../utils/analytics'
import { socketService } from '../../services/socketService'
import { isValidIdentity, sameIdentity, identityName, animalEmoji } from '../../utils/identity'
import { t } from '../../i18n/translate'

import { subscribeRoomName } from '../../services/socketBridge'

export function useGroupFlow(ctx) {
  async function onRoomReady(roomId) {
    ctx.shareScope.setScope(scopeForPrivateRoom(roomId))
    ctx.textQueue.loadRooms([roomId])
    await ctx.fileManager.loadFilesFromRooms(ctx.listRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })
  }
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
    onRoomReady
  })

  // 다른 네트워크 기기를 이 그룹 방에 초대 (목록의 "이 방에 초대"): 방 열쇠는 대상의 임시 공개키로 암호화해 서버가 그대로 전달만 한다
  const groupInvite = useGroupDeviceInvite({
    adapter: socketService.getPairAdapter?.() ?? null,
    privateRooms: ctx.privateRooms,
    socket: ctx.socket,
    notify: ctx.notification,
    t,
    track: trackEvent,
    runJoin: (p) => groupRooms.runJoin(p),
    onRoomReady
  })
  /** 초대 시트가 열린 방에 초대할 수 있는 다른 네트워크 기기 (내 IP 방 기기·이미 방에 있는 기기·나는 뺀다) */
  const groupInviteCandidates = computed(() => {
    const roomId = groupRooms.inviteSheet.value?.roomId
    if (!roomId) return []
    const ip = new Set((ctx.socket.ipRoomDevices?.value || []).map((d) => d.socketId))
    const inRoom = new Set((ctx.socket.privateRoomDevices?.value?.[roomId] || []).map((d) => d.socketId))
    const me = ctx.socket.mySocketId?.value
    return (ctx.socket.globalRoomDevices?.value || []).filter((d) => d.socketId && d.socketId !== me && !ip.has(d.socketId) && !inRoom.has(d.socketId))
  })
  const groupInviteContext = { states: groupInvite.states, invite: groupInvite.invite, cancel: groupInvite.cancel }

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
    groupInvite,
    groupInviteCandidates,
    groupInviteContext,
    legacyStatus,
    legacyPeerName,
    findPeerDevice,
    setStatusIfChanged
  })
}
