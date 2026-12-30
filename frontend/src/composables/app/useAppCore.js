// App.vue 에서 옮겨 온 "useAppCore" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref } from 'vue'
import { useRoomStore } from '../../stores/room'
import { useItemsStore } from '../../stores/items'
import { useDevicesStore } from '../../stores/devices'
import { useClipboard } from '../items/useClipboard'
import { useSocket } from '../room/useSocket'
import { useNotification } from '../ui/useNotification'
import { useDownload } from '../items/useDownload'
import { useTextQueue } from '../items/useTextQueue'
import { usePrivateRooms } from '../room/usePrivateRooms'
import { useSeoMeta } from '../ui/useSeoMeta'
import { usePublicShareGuard } from '../items/usePublicShareGuard'
import { useLockState } from '../items/useLockState'
import { t } from '../../i18n/translate'

export function useAppCore(ctx) {
  // ========================================
  // Composables 초기화
  // ========================================

  const roomStore = useRoomStore() // 방 ID·공유 범위·지금 방은 저장소 하나에서 (stores/room.js)
  const roomManager = roomStore.roomManager
  const itemsStore = useItemsStore() // 파일·텍스트 목록과 지금 방 개수 (stores/items.js)
  const devicesStore = useDevicesStore() // 방별 접속 기기 (stores/devices.js)
  const fileManager = itemsStore.fileManager
  const clipboard = useClipboard()
  const socket = useSocket()
  const notification = useNotification()
  const download = useDownload()
  const textShare = itemsStore.textShare
  const shareScope = roomStore.shareScope
  // 전체 공유로 처음 보낼 때 한 번 확인 (파일 선택/드롭/전역 붙여넣기/텍스트 공유 공통)
  const publicGuard = usePublicShareGuard()
  const lockState = useLockState()
  // 로케일에 맞춰 title/description/og/canonical/lang을 갱신 (언어 전환 시 자동 반영)
  useSeoMeta()
  const isConnecting = ref(false)
  // 다시 해 봐도 연결하지 못한 상태 (다시 보내기·인터넷 복귀 때 풀린다)
  const connectFailed = ref(false)
  // 접속 직후 보관 텍스트를 받아 오는 동안 (목록이 파일만 먼저 뜬 뒤 텍스트가 들어와 다시 밀리지 않게 로딩에 포함한다)
  const initialTextsLoading = ref(false)
  ctx.initialTextsGeneration = 0
  const INITIAL_TEXTS_WAIT_MS = 4000
  const privateRooms = usePrivateRooms()
  // 텍스트 보관(1:1 1일, 같은 네트워크는 방이 빌 때까지, 전체 공유 10분): 1:1 방은 방 키 암호문, 같은 네트워크·전체 공유는 잠금 꺼짐이면 평문, 켜짐이면 암호문
  const textQueue = useTextQueue({ textShare, privateRooms, lockState, t, getMySocketId: () => socket.mySocketId?.value ?? null })

  Object.assign(ctx, {
    roomStore,
    roomManager,
    itemsStore,
    devicesStore,
    fileManager,
    clipboard,
    socket,
    notification,
    download,
    textShare,
    shareScope,
    publicGuard,
    lockState,
    isConnecting,
    connectFailed,
    initialTextsLoading,
    INITIAL_TEXTS_WAIT_MS,
    privateRooms,
    textQueue
  })
}
