import { computed } from 'vue'
import { defineStore } from 'pinia'
import { useSocket } from '../composables/room/useSocket'
import { useRoomStore } from './room'
import { privateRoomIdOfScope } from '../composables/room/useShareScope'

/**
 * 기기 저장소: 방별 접속 기기 목록과 내 식별자를 한곳에서 노출한다.
 * 값의 원천은 useSocket → socketService(room-users 등 서버 이벤트로 갱신)이고, 이 저장소는 그 반응형 상태를 읽기 전용으로 보여 주며
 * "지금 범위의 기기", "텍스트를 받을 다른 기기 수" 같은 파생 값을 한 번만 계산한다.
 */
export const useDevicesStore = defineStore('devices', () => {
  const room = useRoomStore()
  const socket = useSocket()
  const ipDevices = computed(() => socket.ipRoomDevices.value)
  const globalDevices = computed(() => socket.globalRoomDevices.value)
  const privateDevices = computed(() => socket.privateRoomDevices?.value || {})
  const mySocketId = computed(() => socket.mySocketId?.value)
  const myIdentity = computed(() => socket.myIdentity?.value)

  /** 범위('ip' | 'global' | 'prv:<id>')의 접속 기기 (나 포함) */
  function devicesForScope(scope) {
    const prv = privateRoomIdOfScope(scope)
    if (prv) return privateDevices.value[prv] || []
    return (scope === 'global' ? globalDevices.value : ipDevices.value) || []
  }
  /** 지금 범위에서 텍스트를 받을 수 있는 다른 기기 수 (나 제외) */
  const textReceiverCount = computed(() => devicesForScope(room.scope).filter((d) => d.socketId !== mySocketId.value).length)

  return { ipDevices, globalDevices, privateDevices, mySocketId, myIdentity, devicesForScope, textReceiverCount }
})
