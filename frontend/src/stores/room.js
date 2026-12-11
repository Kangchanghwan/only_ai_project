import { computed, markRaw } from 'vue'
import { defineStore } from 'pinia'
import { useRoomManager } from '../composables/room/useRoomManager'
import { useShareScope, privateRoomIdOfScope } from '../composables/room/useShareScope'

/**
 * 방 저장소: ip/global 방 ID(useRoomManager), 공유 범위(useShareScope), 지금 보고 있는 방(activeRoomId)을 한곳에 둔다.
 * 안의 구현은 기존 composable 그대로이고, 이 저장소가 그 인스턴스를 하나만 만들어 앱 전체가 같은 것을 본다.
 * 화면·업로드·QR·하단 배지가 "지금 방"을 따로 계산하지 않고 activeRoomId 하나를 읽는다.
 */
export const useRoomStore = defineStore('room', () => {
  const roomManager = markRaw(useRoomManager())
  const shareScope = markRaw(useShareScope())

  /** 'ip' | 'global' | 'prv:<roomId>' */
  const scope = computed(() => shareScope.scope.value)
  const ipRoomId = computed(() => roomManager.ipRoomId.value)
  const globalRoomId = computed(() => roomManager.globalRoomId.value)
  /** 지금 선택한 범위에 대응하는 방 ID — 피드 필터링·업로드 대상·하단 배지·QR 의 공통 기준 */
  const activeRoomId = computed(() => roomManager.roomIdForScope(scope.value))
  /** 지금 보는 방이 비공개(1:1·그룹) 방이면 그 roomId */
  const activePrivateRoomId = computed(() => privateRoomIdOfScope(scope.value))

  return { roomManager, shareScope, scope, ipRoomId, globalRoomId, activeRoomId, activePrivateRoomId }
})
