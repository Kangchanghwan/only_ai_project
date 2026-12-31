import { shallowReactive } from 'vue'
import { defineStore } from 'pinia'

/** RoomScreenView 가 읽는 연결·기기·방·1:1 상태의 기본값 (props 20개를 대신한다) */
export const roomViewDefaults = () => ({
  textReceiverCount: null,
  textStorageMode: 'none',
  userCount: 1,
  isConnecting: false,
  /** 연결 상태: '' 연결됨 | 'connecting' 첫 연결 중 | 'offline' 연결하지 못함 | 'lost' 쓰던 중 끊겨 다시 잇는 중 */
  linkState: '',
  hasMore: false,
  ipRoomDevices: [],
  globalRoomDevices: [],
  qrUrl: undefined,
  qrPinnedDevice: null,
  myIdentity: null,
  mySocketId: null,
  rerollAvailableAt: 0,
  pairEnabled: false,
  privateRooms: [],
  privateDevices: {},
  pairStates: {},
  pairIncoming: null,
  navActiveRoomId: '',
  roomQrUrl: '',
  navPending: false,
  highlightRoomId: null
})

/**
 * 방 화면 상태 저장소: RoomScreen 컨테이너가 App 의 서비스 값을 여기에 맞춰 두고(setView),
 * RoomScreenView 는 props 대신 이 값을 읽는다. 얕은 반응형이라 배열·객체 안쪽은 원래 반응형 그대로다.
 */
export const useRoomViewStore = defineStore('roomView', () => {
  const view = shallowReactive(roomViewDefaults())
  function setView(patch) { Object.assign(view, patch) }
  return { view, setView }
})
