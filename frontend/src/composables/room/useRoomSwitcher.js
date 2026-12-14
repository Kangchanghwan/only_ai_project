import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoomMembers } from './useRoomMembers'
import { roomDisplayName } from '../../utils/roomDisplayName'
import { isValidIdentity, identityName } from '../../utils/identity'
import { isMeDevice, countRoomDevices } from '../../utils/devices'
import { isGroupRoomId } from '../../utils/groupRoom'
import { privateRoomIdOfScope, scopeForPrivateRoom } from './useShareScope'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * 방 바꾸기 공통 데이터·동작: 방 줄 목록(roomRows), 방 선택·이름 바꾸기·나가기·새 방.
 * PC 는 RoomListSheet, 모바일은 RoomsTab/방 전환 시트가 같은 roomRows 를 보여 준다.
 * props 는 RoomScreenView 의 props(privateRooms, privateDevices, mySocketId, myIdentity, scope).
 */
export function useRoomSwitcher(props, emit) {
  const { t } = useI18n()
  // 방마다 나를 뺀 구성원(접속 중 + 마지막으로 본 아바타) / 방 목록 시트 / 이름 바꾸기 시트
  const roomMembersApi = useRoomMembers({
    privateDevices: () => props.privateDevices,
    mySocketId: () => props.mySocketId,
    myIdentity: () => props.myIdentity,
    roomIds: () => props.privateRooms.filter((r) => isGroupRoomId(r.roomId)).map((r) => r.roomId)
  })
  const roomMembers = computed(() => {
    const out = {}
    for (const r of props.privateRooms) if (isGroupRoomId(r.roomId)) out[r.roomId] = roomMembersApi.membersOf(r.roomId)
    return out
  })
  const peerLabel = (room) => (isValidIdentity(room.peer?.identity) ? identityName(room.peer.identity, t) : t('pair.unknownDevice'))
  const roomRows = computed(() => props.privateRooms.map((r) => {
    const group = isGroupRoomId(r.roomId)
    const devs = props.privateDevices[r.roomId]
    const members = group ? roomMembers.value[r.roomId] || [] : []
    const current = privateRoomIdOfScope(props.scope) === r.roomId
    return {
      roomId: r.roomId,
      label: roomDisplayName(props.privateRooms, r.roomId, t('group.unnamed'), peerLabel),
      isGroup: group,
      peer: r.peer,
      members,
      // 나를 뺀 접속 기기 수 / 이 방에 내가 접속해 있는가
      online: Array.isArray(devs) ? devs.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)).length : 0,
      connected: Array.isArray(devs) && devs.length > 0,
      // 지금 접속 중인 기기 수(나 포함). PC 방 띠·내 방 목록·모바일 목록이 같은 값을 쓴다
      deviceCount: countRoomDevices(devs, props.mySocketId, props.myIdentity),
      current,
      stale: group && !current && !roomMembersApi.hasKnown(r.roomId) && typeof r.createdAt === 'number' && r.createdAt > 0 && Date.now() - r.createdAt > DAY_MS
    }
  }))
  const roomListOpen = ref(false)
  const renameTarget = ref(null)
  function pickRoom(roomId) {
    roomListOpen.value = false
    emit('select-scope', scopeForPrivateRoom(roomId))
  }
  function openRename(roomId) {
    const row = roomRows.value.find((r) => r.roomId === roomId)
    if (!row || !row.isGroup) return
    const room = props.privateRooms.find((r) => r.roomId === roomId)
    renameTarget.value = { roomId, name: room?.name || row.label }
  }
  function saveRename(name) {
    const target = renameTarget.value
    renameTarget.value = null
    if (target) emit('rename-room', { roomId: target.roomId, name })
  }
  function leaveRooms(ids) {
    emit('leave-rooms', ids)
    if (props.privateRooms.length - ids.length <= 0) roomListOpen.value = false
  }
  function createFromList() {
    roomListOpen.value = false
    emit('group-add')
  }
  return { peerLabel, roomMembersApi, roomMembers, roomRows, roomListOpen, renameTarget, pickRoom, openRename, saveRename, leaveRooms, createFromList }
}
