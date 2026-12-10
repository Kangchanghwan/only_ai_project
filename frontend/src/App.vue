<script setup>
/**
 * App.vue - 메인 애플리케이션 컴포넌트
 *
 * 전체 공유 룸(room-shared)과 IP 격리 룸에 동시 입장합니다.
 * 업로드 시 공유 대상을 선택할 수 있습니다.
 */
import { deleteConfirmNames } from './utils/deleteConfirmNames'
import { onMounted, onUnmounted, ref, computed, watch, nextTick, defineAsyncComponent, provide } from 'vue'
import { useRoomManager } from './composables/useRoomManager'
import { useFileManager } from './composables/useFileManager'
import { useClipboard } from './composables/useClipboard'
import { useSocket } from './composables/useSocket'
import { useNotification } from './composables/useNotification'
import { useDownload } from './composables/useDownload'
import { useMultiDownload } from './composables/useMultiDownload'
import { prepareLockedEntry, lockedNameOf, openLockedFile, decryptToWriter } from './services/lockedDownloader.js'
import { useTextShare } from './composables/useTextShare'
import { useTextQueue, textBytes, TEXT_QUEUE_MAX_BYTES, TEXT_QUEUE_SENDER_QUOTA } from './composables/useTextQueue'
import { roomDisplayName } from './utils/roomDisplayName'
import { useShareScope, isPrivateScope, privateRoomIdOfScope, scopeForPrivateRoom } from './composables/useShareScope'
import { usePrivateRooms } from './composables/usePrivateRooms'
import { checkReturn as checkReturnVisit } from './utils/activationMetrics'
import { usePairFlow } from './composables/usePairFlow'
import { useGroupRooms } from './composables/useGroupRooms'
import { useRoomNames } from './composables/useRoomNames'
import { useSeoMeta } from './composables/useSeoMeta'
import { usePublicShareGuard } from './composables/usePublicShareGuard'
import { useLockState } from './composables/useLockState'
import { isEditableTarget } from './utils/editable'
import { parseRoute } from './utils/router'
import { parseInvite } from './utils/groupInvite'
import { isGroupRoomId } from './utils/groupRoom'
import { roomKindOfScope, withVia } from './utils/folderMetrics'
import { applyFileMessage } from './utils/applyFileMessage'
import { makeFolderEr, hasEncFolder, resolveFolderMessage } from './utils/privateFolder'
import { trackEvent } from './utils/analytics'
import { trackUploadFileInfo, textMetaParams } from './utils/uploadMeta'
import { reportError } from './utils/userErrors.js'
import { useArrivalBadge } from './composables/useArrivalBadge'
import { useNavUnread } from './composables/useNavUnread'
import { usePush } from './composables/usePush'
import { useNextTimeHint, pickPairTarget } from './composables/useNextTimeHint'
import { shouldSkipPresenceToast, trackPresenceSkipped } from './utils/crowdedPresence'
import WindowDropOverlay from './components/WindowDropOverlay.vue'
import { parseSendLink, consumePendingSendLink } from './utils/sendLink'
import { formatSizeMB } from './utils/fileUtils'
import { socketService } from './services/socketService'
import { r2Service } from './services/r2Service'
import { useFolderShare } from './composables/useFolderShare'
import { roomHashOf } from './utils/contentFingerprint'
import { FOLDER_SHARE_KEY } from './utils/folderShareContext'
import { RECEIVE_FOLDER_KEY } from './utils/receiveFolderContext'
import { useReceiveFolder } from './composables/useReceiveFolder'
import { startP2pProbe } from './services/p2pProbe'
import { openFileInNewTab } from './utils/openFile'
import { createUploadProgress, cancelUpload, cancelAllUploads } from './utils/uploadProgress'
import { createRoomPresence, presenceKey } from './utils/roomPresence'
import { isValidIdentity, sameIdentity, identityName, describeConnected, animalEmoji } from './utils/identity'
import { t } from './i18n/translate'

import RoomScreen from './components/RoomScreen.vue'
import ConfirmSheet from './components/mobile/ConfirmSheet.vue'
import NotificationToast from './components/NotificationToast.vue'
import { useQrHost } from './composables/useQrHost'
import { useQrArrival } from './composables/useQrArrival'
import { parseQrLink } from './utils/qrLink'

// 드물게 보이는 화면·시트는 필요할 때 따로 불러온다 (첫 화면 번들에서 제외)
const DownloadPage = defineAsyncComponent(() => import('./components/DownloadPage.vue'))
const LockedLinkPage = defineAsyncComponent(() => import('./components/LockedLinkPage.vue'))
const PublicShareConfirm = defineAsyncComponent(() => import('./components/PublicShareConfirm.vue'))
const PairRequestSheet = defineAsyncComponent(() => import('./components/PairRequestSheet.vue'))
const PairConfirmSheet = defineAsyncComponent(() => import('./components/PairConfirmSheet.vue'))
const GroupInviteSheet = defineAsyncComponent(() => import('./components/GroupInviteSheet.vue'))
const LegacyInviteSheet = defineAsyncComponent(() => import('./components/LegacyInviteSheet.vue'))
const MultiDownloadSheet = defineAsyncComponent(() => import('./components/MultiDownloadSheet.vue'))
const GroupJoinSheet = defineAsyncComponent(() => import('./components/GroupJoinSheet.vue'))
const RoomAddSheet = defineAsyncComponent(() => import('./components/RoomAddSheet.vue'))
const PictureCodeEnterSheet = defineAsyncComponent(() => import('./components/PictureCodeEnterSheet.vue'))
const ShareConfirmSheet = defineAsyncComponent(() => import('./components/ShareConfirmSheet.vue'))

// ========================================
// Composables 초기화
// ========================================

const roomManager = useRoomManager()
const fileManager = useFileManager()
const clipboard = useClipboard()
const socket = useSocket()
const notification = useNotification()
const download = useDownload()
const textShare = useTextShare()
const shareScope = useShareScope()
// 전체 공유로 처음 보낼 때 한 번 확인 (파일 선택/드롭/전역 붙여넣기/텍스트 공유 공통)
const publicGuard = usePublicShareGuard()
const lockState = useLockState()
// 로케일에 맞춰 title/description/og/canonical/lang을 갱신 (언어 전환 시 자동 반영)
useSeoMeta()
const isConnecting = ref(false)
// 접속 직후 보관 텍스트를 받아 오는 동안 (목록이 파일만 먼저 뜬 뒤 텍스트가 들어와 다시 밀리지 않게 로딩에 포함한다)
const initialTextsLoading = ref(false)
let initialTextsGeneration = 0
const INITIAL_TEXTS_WAIT_MS = 4000
const privateRooms = usePrivateRooms()
// 텍스트 10분 보관: 1:1 방은 방 키 암호문, 같은 네트워크·전체 공유는 잠금 꺼짐이면 평문, 켜짐이면 암호문
const textQueue = useTextQueue({ textShare, privateRooms, lockState, t, getMySocketId: () => socket.mySocketId?.value ?? null })

// 기기가 들어오고 나가면 어느 방인지 붙여 토스트로 알린다 (같은 네트워크·내 그룹 방).
// 이름표(동물)로 세므로 잠깐 끊겼다 돌아온 기기는 알리지 않는다(나감은 20초 기다림). 전체 공유는 모르는 사람이라 알리지 않는다.
function presenceRoomName(roomKey) {
  const r = privateRooms.rooms.find((x) => x.roomId === roomKey)
  return r ? roomDisplayName(privateRooms.rooms, r.roomId, t('group.unnamed')) : t('group.unnamed')
}
function presenceToast(kind, roomKey, device) {
  if (!isValidIdentity(device?.identity)) return
  // 초대 시트가 "들어왔어요"를 이미 알렸거나 곧 알릴 방은 같은 토스트를 또 띄우지 않는다
  if (kind === 'join' && roomKey !== 'ip' && groupRooms.recentlyAnnounced?.(roomKey)) return
  // 기기가 많은 같은 네트워크(교실 등)는 조용히. 기기 수는 기기 카드의 "다른 기기 N대"로 보인다
  const others = presence.count(roomKey)
  if (shouldSkipPresenceToast(roomKey, others)) { trackPresenceSkipped(others); return }
  const emoji = animalEmoji(device.identity.animal)
  // 들어옴은 기기·브라우저까지, 나감은 이름만
  const who = kind === 'join' ? `${emoji} ${describeConnected(device, t)}` : `${emoji} ${identityName(device.identity, t)}`
  const key = `presence.${kind === 'join' ? 'joined' : 'left'}${roomKey === 'ip' ? 'Ip' : 'Room'}`
  notification.showInfo(t(key, { who, room: roomKey === 'ip' ? '' : presenceRoomName(roomKey) }))
  trackEvent(kind === 'join' ? 'new_device_toast' : 'device_left_toast', { scope: roomKey === 'ip' ? 'ip' : 'room' })
}
const presence = createRoomPresence({
  onJoin: (roomKey, device) => presenceToast('join', roomKey, device),
  onLeave: (roomKey, device) => presenceToast('leave', roomKey, device),
})
const presenceMe = () => ({
  mySocketId: socket.mySocketId.value,
  myKey: isValidIdentity(socket.myIdentity?.value) ? presenceKey({ identity: socket.myIdentity.value }) : null,
})
watch(
  () => socket.ipRoomDevices.value,
  (devices) => presence.update('ip', devices, presenceMe())
)
watch(
  () => [socket.privateRoomDevices?.value, privateRooms.rooms.map((r) => `${r.roomId}:${r.status}`).join('|')],
  () => {
    const byRoom = socket.privateRoomDevices?.value || {}
    const mine = new Set()
    for (const r of privateRooms.rooms) {
      if (!isGroupRoomId(r.roomId) || r.status === 'left') continue
      mine.add(r.roomId)
      if (r.status === 'connecting') continue
      if (Array.isArray(byRoom[r.roomId])) presence.update(r.roomId, byRoom[r.roomId], presenceMe())
    }
    for (const roomId of Object.keys(byRoom)) if (!mine.has(roomId)) presence.forget(roomId)
  }
)
// 초대 시트가 열린 방에 새 기기가 들어오면 알리고 시트를 닫는다
watch(
  () => socket.privateRoomDevices?.value,
  (byRoom) => {
    for (const [roomId, devices] of Object.entries(byRoom || {})) groupRooms.handleRoomDevices?.(roomId, devices)
  },
  { deep: true }
)
onUnmounted(() => presence.dispose())

async function handleRerollIdentity() {
  const result = await socket.rerollIdentity()
  if (result?.ok) trackEvent('identity_reroll')
  // 이름이 그대로일 때만 '잠시 후 다시' 안내를 띄운다 (바뀌었을 땐 안내 없이 버튼만 잠깐 잠근다)
  else if (result?.error === 'cooldown' || result?.error === 'COOLDOWN') notification.showInfo(t('mobile.rerollWait'))
}

const currentRoute = ref({ type: 'home' })

// 룸별 목록 페이지 크기. 백엔드가 최신순으로 정렬해 주므로 첫 페이지가 곧 최신 파일들이다.
// 10개였을 때는 R2 이름순 첫 10개만 보여 방금 올린 파일이 "더 보기" 뒤에 숨는 문제가 있었다.
const FILE_PAGE_SIZE = 50

/** 목록 조회 대상: ip/global + 내가 들어가 있는 1:1 비공개 방 */
const allRoomIds = computed(() => [
  ...roomManager.roomIds.value,
  // 아직 입장권으로 다시 들어가지 못한 방('connecting')은 토큰이 없어 조회하지 않는다
  ...privateRooms.rooms.filter((r) => r.status !== 'connecting').map((r) => r.roomId)
])

/** 메시지의 roomId가 내가 들어간 방(ip, global, 내 비공개 방)인지 */
const isMyRoom = (roomId) =>
  !!roomId && (roomManager.roomIds.value.includes(roomId) || privateRooms.has(roomId))

/** socketService.publishMessage의 target: 'ip' | 'global' | 비공개 roomId */
const publishTargetForScope = (scope) => privateRoomIdOfScope(scope) ?? scope
function publishTargetForRoom(roomId) {
  if (privateRooms.has(roomId)) return roomId
  return roomId === roomManager.globalRoomId.value ? 'global' : 'ip'
}

// 1:1 연결 흐름 (요청/확인 시트, 완료 처리). 소켓 어댑터가 없는 환경(테스트)에서는 비활성
// 빈 화면 QR 연결: PC는 QR에 담을 회차를 만들고 QR로 온 요청을 확인한다 (서버에는 아무것도 등록하지 않는다)
const myPresenceKey = () => (isValidIdentity(socket.myIdentity?.value) ? presenceKey({ identity: socket.myIdentity.value }) : null)
const qrHost = useQrHost({ getSocketId: () => socket.mySocketId?.value ?? null, getIdentityKey: myPresenceKey })
const pairFlow = usePairFlow({
  adapter: socketService.getPairAdapter?.() ?? null,
  qrVerify: (p) => qrHost.verify(p),
  privateRooms,
  notify: notification,
  track: trackEvent,
  t,
  leaveRoom: (roomId) => socket.leavePrivate?.(roomId),
  getMyName: () => {
    const id = socket.myIdentity?.value
    return isValidIdentity(id) ? identityName(id, t) : ''
  },
  getRoomDeviceCount: (roomId) => {
    const devs = socket.privateRoomDevices?.value?.[roomId]
    return Array.isArray(devs) ? devs.length : null
  },
  getRoomDevices: (roomId) => socket.privateRoomDevices?.value?.[roomId] ?? null,
  getMySocketId: () => socket.mySocketId?.value ?? null,
  onRoomReady: async (roomId) => {
    // 새 방 탭으로 자동 이동하고, 그 방의 파일 목록을 불러온다
    shareScope.setScope(scopeForPrivateRoom(roomId))
    await fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })
  }
})
// 받은 요청 시트: 요청 + (내가 수락해서 상대 확인을 기다리는 동안 같은 시트의 대기 문구). 옛 흐름의 그림 확인 시트가 뜨면 숨긴다
const incomingSession = computed(() =>
  pairFlow.confirming.value ? null : pairFlow.incoming.value || pairFlow.respondedWaiting.value
)

// 그룹 방: 만들기·초대 QR·초대 링크로 들어오기(확인 시트를 거친다). 초대 링크/입장권/방 비밀은 분석 이벤트에 싣지 않는다
async function waitSocketRegistered() {
  for (let i = 0; i < 150; i++) {
    if (socket.isConnected?.value && socket.mySocketId?.value) return true
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}
const isMobile = /iPhone|iPad|iPod|Android|Mobi/i.test(typeof navigator !== 'undefined' ? navigator.userAgent || '' : '')
// 방 이름 바꾸기(방 전원 공유): 방 키로 암호화해 서버를 거쳐 전한다. 서버가 보내는 새 이름은 복호화에 실패하면 무시한다
const roomNames = useRoomNames({ privateRooms, socket })
socketService.onPair?.('room-name', (p) => { if (p && typeof p.roomId === 'string') roomNames.applyRemote(p.roomId, p.name) })
async function handleRenameRoom({ roomId, name }) {
  const result = await roomNames.renameRoom(roomId, name)
  if (result === 'ok') notification.showSuccess(t('roomList.renamed'))
  else notification.showError(t('roomList.renameFailed'))
}
async function handleLeaveRooms(ids) {
  for (const id of ids) await handlePrivateLeave(id)
}

const groupRooms = useGroupRooms({
  privateRooms,
  roomNames,
  socket,
  notify: notification,
  track: trackEvent,
  t,
  getMyName: () => {
    const id = socket.myIdentity?.value
    return isValidIdentity(id) ? identityName(id, t) : ''
  },
  waitRegistered: waitSocketRegistered,
  getCodeSocket: () => socketService.getCodeAdapter?.() ?? null,
  isMobile,
  getRoomDevices: (roomId) => socket.privateRoomDevices?.value?.[roomId] ?? null,
  getMySocketId: () => socket.mySocketId?.value ?? null,
  describeDevice: (d) => (isValidIdentity(d?.identity) ? `${animalEmoji(d.identity.animal)} ${identityName(d.identity, t)}` : ''),
  onAlreadyIn: (roomId) => shareScope.setScope(scopeForPrivateRoom(roomId)),
  onRoomReady: async (roomId) => {
    shareScope.setScope(scopeForPrivateRoom(roomId))
    textQueue.loadRooms([roomId])
    await fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })
  }
})

const legacyRoom = computed(() => {
  const id = groupRooms.legacySheet.value?.roomId
  return id ? privateRooms.rooms.find((r) => r.roomId === id) || null : null
})
const legacyStatus = computed(() => legacyRoom.value?.status ?? '')
const legacyPeerName = computed(() => (isValidIdentity(legacyRoom.value?.peer?.identity) ? identityName(legacyRoom.value.peer.identity, t) : ''))

const deviceIsPeer = (d, peer) =>
  !!peer && (peer.socketId ? d.socketId === peer.socketId : sameIdentity(d.identity, peer.identity))

/** 1:1 방 접속 기기 목록에서 상대 기기 찾기 (방에는 나와 상대뿐이므로 "내가 아닌 기기") */
const findPeerDevice = (devs, peer) => {
  const me = socket.mySocketId?.value
  return devs.find((d) => (me ? d.socketId !== me : deviceIsPeer(d, peer))) || null
}

/** 상태가 그대로면 setStatus를 부르지 않는다 (불필요한 반응형 갱신 방지) */
function setStatusIfChanged(room, status) {
  if (room.status !== status) privateRooms.setStatus(room.roomId, status)
}

// 상대 접속 상태: 그 방의 room-users에 상대가 있으면 접속 중, 없으면 오프라인(나갔다고 보지 않는다).
// 'left'는 private-left 메시지로만, 'connecting'은 입장권으로 다시 들어가기 전까지 그대로 둔다.
function syncPrivateStatuses() {
  const byRoom = socket.privateRoomDevices?.value || {}
  for (const r of privateRooms.rooms) {
    if (r.status === 'left' || r.status === 'connecting') continue
    const devs = byRoom[r.roomId]
    if (!Array.isArray(devs)) continue
    if (isGroupRoomId(r.roomId)) {
      // 그룹 방은 상대가 한 명이 아니다: 다른 기기가 하나라도 있으면 접속 중
      const me = socket.mySocketId?.value
      setStatusIfChanged(r, devs.some((d) => d.socketId !== me) ? 'online' : 'offline')
      continue
    }
    const peerDev = findPeerDevice(devs, r.peer)
    if (peerDev) privateRooms.setPeer(r.roomId, peerDev)
    setStatusIfChanged(r, peerDev ? 'online' : 'offline')
  }
}
watch(
  () => [socket.privateRoomDevices?.value, privateRooms.rooms.length],
  syncPrivateStatuses,
  { deep: true }
)

// 연결이 끊기면 서버 쪽 방 입장도 사라지므로, 다시 입장하기 전까지 "연결 중"으로 표시한다
watch(
  () => socket.isConnected?.value,
  (connected) => {
    if (connected !== false) return
    for (const r of privateRooms.rooms) if (r.status !== 'left') privateRooms.setStatus(r.roomId, 'connecting')
  }
)

// 저장된 1:1 방을 시작하자마자 "연결 중…" 탭으로 보여 준다 (IndexedDB 불가 시 빈 목록)
privateRooms.hydrate().then(() => checkReturnVisit(privateRooms.rooms.length > 0)).catch(() => {})

let rejoinRunning = null
/** 정원이 찬 그룹 방 안내는 방마다 한 번만 */
const fullNotified = new Set()
/** 저장된 입장권으로 1:1 방에 다시 들어간다 (registered/재연결/연결 복구 뒤) */
function rejoinPrivateRooms() {
  if (!rejoinRunning) {
    rejoinRunning = doRejoinPrivateRooms()
      .catch((e) => console.warn('[App] 1:1 방 다시 입장 실패:', e?.message || e))
      .finally(() => { rejoinRunning = null })
  }
  return rejoinRunning
}

async function doRejoinPrivateRooms() {
  await privateRooms.hydrate()
  const targets = privateRooms.rooms.filter((r) => r.status !== 'left' && r.ticket)
  if (targets.length === 0 || typeof socket.joinPrivate !== 'function') return
  const res = await socket.joinPrivate(targets.map((r) => r.ticket))
  if (!res?.ok) return
  const me = socket.mySocketId?.value
  const joined = []
  for (const entry of res.rooms || []) {
    if (!privateRooms.has(entry.roomId)) continue
    privateRooms.setTicket(entry.roomId, entry.ticket)
    roomNames.syncEntry(entry).catch(() => {})
    const devs = Array.isArray(entry.devices) ? entry.devices : []
    const peerDev = devs.find((d) => d.socketId !== me) || null
    if (isGroupRoomId(entry.roomId)) {
      privateRooms.setStatus(entry.roomId, peerDev ? 'online' : 'offline')
      joined.push(entry.roomId)
      continue
    }
    if (peerDev) privateRooms.setPeer(entry.roomId, peerDev)
    privateRooms.setStatus(entry.roomId, peerDev ? 'online' : 'offline')
    joined.push(entry.roomId)
  }
  // 정원이 찬 그룹 방: 방 기록은 지우지 않고 오프라인으로 둔다 (다음 재접속 때 다시 들어가 본다)
  let fullNew = false
  for (const roomId of res.full || []) {
    if (!privateRooms.has(roomId)) continue
    privateRooms.setStatus(roomId, 'offline')
    if (!fullNotified.has(roomId)) { fullNotified.add(roomId); fullNew = true }
  }
  if (fullNew) notification.showInfo(t('group.full'))
  let expired = 0
  let expiredGroup = 0
  for (const ticket of res.invalid || []) {
    const r = targets.find((x) => x.ticket === ticket)
    if (!r) continue
    if (shareScope.scope.value === scopeForPrivateRoom(r.roomId)) shareScope.setScope('ip')
    privateRooms.removeRoom(r.roomId)
    if (isGroupRoomId(r.roomId)) expiredGroup++
    else expired++
  }
  // 1:1 방이 하나라도 만료됐으면 1:1 문구, 그룹 방만 만료됐으면 그룹 문구
  if (expired > 0) notification.showInfo(t('pair.expired'))
  else if (expiredGroup > 0) notification.showInfo(t('group.expired'))
  if (joined.length > 0) {
    trackEvent('pair_rejoin', { count: joined.length })
    textQueue.loadRooms(joined)
    await fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })
  }
}

async function handlePrivateLeave(roomId) {
  if (!privateRooms.has(roomId)) return
  const res = await socket.leavePrivate?.(roomId)
  if (res && !res.ok && res.code !== 'NOT_MEMBER') {
    notification.showError(t(isGroupRoomId(roomId) ? 'group.leaveFailed' : 'pair.errors.leaveFailed'))
    return
  }
  trackEvent(isGroupRoomId(roomId) ? 'group_leave' : 'pair_leave')
  if (shareScope.scope.value === scopeForPrivateRoom(roomId)) shareScope.setScope('ip')
  privateRooms.removeRoom(roomId)
  fileManager.clearRoomFiles?.(roomId)
  textShare.clearTextsForRoom(roomId)
}

function handlePrivateLeftMessage(message) {
  if (!privateRooms.has(message.roomId)) return
  // 그룹 방은 다른 기기가 나가도 방은 그대로다 (기기 목록은 room-users로 갱신된다)
  if (isGroupRoomId(message.roomId)) return
  // 상대가 연결을 끊음: 화면에는 안내용으로 남기고 내 저장소에서는 지운다(setStatus가 처리)
  privateRooms.setStatus(message.roomId, 'left')
  notification.showInfo(t('pair.peerLeftToast'))
}

// 현재 선택된 scope('ip'|'global')에 대응하는 룸 ID — 피드 필터링/업로드 대상 공통 기준
const activeRoomId = computed(() => roomManager.roomIdForScope(shareScope.scope.value))

// 화면에 표시할 파일/텍스트를 활성 scope로 필터링한다.
// 실제 데이터 로딩(loadFilesFromRooms, 소켓 수신)은 두 룸 모두 백그라운드로 계속 진행되며,
// 필터링은 표시 시점에만 적용되므로 탭 전환은 네트워크 요청 없이 즉시 반영된다.
const visibleFiles = computed(() =>
  fileManager.files.value.filter(f => f.roomId === activeRoomId.value)
)
// 보관 남은 시간 표시·만료 정리용 시계 (15초마다)
const nowTick = ref(Date.now())
let nowTimer = null
let lastListSync = 0
/** 방 목록을 서버와 다시 맞춘다. 올린 직후·탭이 다시 보일 때 (모바일 브라우저가 파일 고르는 사이 탭을 멈춰도 목록이 어긋나지 않게) */
function syncFileList(minGapMs = 4000) {
  const now = Date.now()
  if (now - lastListSync < minGapMs || roomManager.roomIds.value.length === 0) return
  lastListSync = now
  Promise.resolve(fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })).catch(() => {})
}
function onNowVisibility() {
  if (document.hidden) return
  syncFileList()
  nowTick.value = Date.now()
  textQueue.expire(nowTick.value)
}
/** 삭제 되돌리기 대기 중이라 화면에서만 숨긴 글 id */
const hiddenTextIds = ref(new Set())
const visibleTexts = computed(() => {
  void lockState.version.value // 비밀번호를 확인하면 보관 취소 가능 여부가 바뀐다
  void nowTick.value // 15초마다 다시 계산 (텍스트가 바뀔 때도 다시 계산되므로 시각은 지금 값을 쓴다)
  const now = Date.now()
  return textShare.sharedTexts.value
    .filter(t => t.roomId === activeRoomId.value && !hiddenTextIds.value.has(t.id))
    .map((t) => {
      const queued = textQueue.isQueued(t, now)
      return { ...t, expiresAt: queued ? t.expiresAt : undefined, remainingMs: queued ? t.expiresAt - now : 0, canCancel: textQueue.canCancel(t, now) }
    })
})

/** 현재 범위에서 텍스트를 받을 수 있는 다른 기기 수 (나 제외) */
const textReceiverCount = computed(() => {
  const me = socket.mySocketId?.value
  const scope = shareScope.scope.value
  const prvId = privateRoomIdOfScope(scope)
  const devices = prvId
    ? socket.privateRoomDevices?.value?.[prvId] || []
    : scope === 'global' ? socket.globalRoomDevices.value : socket.ipRoomDevices.value
  return (devices || []).filter((d) => d.socketId !== me).length
})

/**
 * 지금 범위로 보내는 텍스트를 어떻게 보관하는지:
 * 'private' 1:1 방 키 암호문 | 'locked' 범위 잠금 암호문 | 'plain' 평문 | 'none' 보관 안 함(구버전 백엔드)
 */
const textStorageMode = computed(() => {
  if (textQueue.supported.value === false) return 'none'
  const scope = shareScope.scope.value
  if (isPrivateScope(scope)) return 'private'
  return lockState.isLocked(scope) ? 'locked' : 'plain'
})

// 비밀번호를 확인하면(잠긴 파일을 풀었거나 잠금을 켬) 같은 묶음의 잠긴 텍스트도 푼다
watch(() => lockState.version.value, () => textQueue.unlockKnown())

// 이벤트 리스너 cleanup 함수들을 저장
let cleanupUserLeft = null
let cleanupOnMessage = null

// ========================================
// 재연결 콜백 등록
// ========================================

const offReconnected = socket.onReconnected(({ recovered = false } = {}) => {
  // 재접속 후 처음 받는 목록은 초기 목록으로 취급해 토스트를 띄우지 않는다
  presence.markInitial()
  console.log('[App] 재연결 완료')
  roomManager.setRooms({
    globalRoomId: socket.globalRoomId.value,
    ipRoomId: socket.ipRoomId.value
  })
  // 폴더 공유 중이면 공유자 등록을 다시 보낸다 (서버가 재시작했거나 소켓이 새로 만들어졌을 수 있다)
  folderShare.onReconnected()

  if (recovered) {
    // 연결 복구: 방 입장·못 받은 메시지는 서버가 이미 되살렸다. 목록·텍스트·방 입장을 다시 묻는 왕복을 모두 건너뛴다
    for (const r of privateRooms.rooms) if (r.status === 'connecting') privateRooms.setStatus(r.roomId, 'offline')
    syncPrivateStatuses()
    notification.showSuccess(t('notification.reconnected'))
    return
  }

  // 기존 이벤트 리스너 정리 후 재설정
  if (cleanupUserLeft) cleanupUserLeft()
  if (cleanupOnMessage) cleanupOnMessage()
  setupSocketListeners()

  // 파일 목록 다시 로드
  fileManager.clearFiles()
  textShare.clearAllTexts()
  fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })
  // 보관 중인 텍스트(10분)를 다시 받는다. 같은 textId는 한 번만 보인다
  textQueue.loadRooms(allRoomIds.value)
  // 1:1 방은 서버가 소켓별로 입장을 기억하므로 입장권으로 다시 들어간다 (끝나면 파일 목록도 다시 불러온다)
  rejoinPrivateRooms()
  push.sync()

  notification.showSuccess(t('notification.reconnected'))
})

// 복구된 연결에서 같은 네트워크 방이 바뀌면(와이파이 전환 등) 새 방 기준으로 목록·접속 기기를 다시 맞춘다
const offIpRoomChanged = socket.onIpRoomChanged?.(() => {
  presence.markInitial()
  roomManager.setRooms({
    globalRoomId: socket.globalRoomId.value,
    ipRoomId: socket.ipRoomId.value
  })
  fileManager.clearFiles()
  textShare.clearAllTexts()
  fileManager.loadFilesFromRooms(allRoomIds.value, { limit: FILE_PAGE_SIZE })
  textQueue.loadRooms(allRoomIds.value)
})

// ========================================
// 룸 관리 및 소켓 통신
// ========================================

/**
 * 공유 룸에 연결하고 관련 이벤트 리스너를 설정합니다.
 */
let hasConnectedOnce = false
async function connectToRoom() {
  isConnecting.value = true
  await new Promise((resolve) => setTimeout(resolve, 245))
  try {
    // 기존 연결 및 리스너 정리
    if (socket.isConnected.value) {
      socket.disconnect()
    }
    if (cleanupUserLeft) cleanupUserLeft()
    if (cleanupOnMessage) cleanupOnMessage()
    fileManager.clearFiles()
    textShare.clearAllTexts()

    // 소켓 연결 (자동으로 전체 공유 룸 + IP 격리 룸에 입장)
    const { globalRoomId, ipRoomId } = await socket.connect()

    roomManager.setRooms({ globalRoomId, ipRoomId })
    // 파일 로딩을 백그라운드에서 실행 (룸별 최신 FILE_PAGE_SIZE개, 나머지는 "더 보기")
    fileManager.loadFilesFromRooms(roomManager.roomIds.value, { limit: FILE_PAGE_SIZE })
    // 내가 없는 동안 보관된 텍스트(10분)를 받는다 (1:1 방은 다시 입장한 뒤 불러온다)
    const textsGeneration = ++initialTextsGeneration
    initialTextsLoading.value = true
    const releaseTexts = () => { if (textsGeneration === initialTextsGeneration) initialTextsLoading.value = false }
    // 응답이 늦어도 목록을 계속 가리지 않도록 기다리는 시간에 상한을 둔다
    const textsTimer = setTimeout(releaseTexts, INITIAL_TEXTS_WAIT_MS)
    Promise.resolve(textQueue.loadRooms(roomManager.roomIds.value)).catch(() => {}).finally(() => { clearTimeout(textsTimer); releaseTexts() })
    // 정상적인 첫 연결은 알리지 않는다. 한 번 연결된 뒤 다시 연결될 때만 알린다
    if (hasConnectedOnce) notification.showSuccess(t('notification.connected'))
    hasConnectedOnce = true
    // 저장된 1:1 방에 입장권으로 다시 들어간다 (백그라운드)
    rejoinPrivateRooms()
    // 도착 알림을 켜 둔 기기는 구독을 서버에 다시 맞춘다 (꺼져 있으면 아무 일도 없다)
    push.sync()

    // 새 이벤트 리스너 설정
    setupSocketListeners()

    // P2P 연결 사전 점검 (화면 변화 없음, 실패해도 무영향, 내부에서 예외를 모두 처리)
    startP2pProbe(socketService)
  } catch (error) {
    console.error('[App] 연결 실패:', error)
    reportError('connect', error)
    notification.showError(t('errors.connectUser'))
    roomManager.leaveRoom()
  } finally {
    isConnecting.value = false
  }
}

// 탭이 뒤에 있을 때 도착 표시 (제목 숫자·파비콘 점·선택 알림)
const navUnread = useNavUnread()
const arrival = useArrivalBadge({ getMySocketId: () => socket.mySocketId?.value, isMobile })
// 여러 파일 받기 시트가 열려 있으면 안내를 띄우지 않는다 (시트 버튼을 가린다)
const nextTime = useNextTimeHint({
  isBlocked: () => arrival.promptVisible.value || !!multiDownload.sheet.value,
  // 같은 네트워크에서 상대가 정확히 1대이고 아직 방이 없을 때만 '방으로 연결' 힌트
  getPairTarget: (scope) => (pairFlow.enabled ? pickPairTarget({
    scope,
    devices: socket.ipRoomDevices.value,
    mySocketId: socket.mySocketId?.value ?? null,
    pairStates: pairFlow.pairStates.value,
    rooms: privateRooms.rooms,
    busy: !!(pairFlow.incoming.value || pairFlow.respondedWaiting.value || pairFlow.confirming.value),
  }) : null),
  onPair: (device) => pairFlow.invite(device), // 기기 카드 '연결'과 같은 초대 흐름
})
const nextTimePeerName = computed(() => {
  const id = nextTime.peer.value?.identity
  return isValidIdentity(id) ? identityName(id, t) : t('pair.unknownDevice')
})

// 도착 알림(Web Push): 비공개 방이 바뀌면 서버에 묶음을 다시 맞춘다
const push = usePush()
watch(
  () => privateRooms.rooms.filter((r) => r.status !== 'left' && r.ticket).map((r) => `${r.roomId}:${r.ticket}`).join('|'),
  () => push.syncSoon()
)

/** 알림을 눌러 들어왔을 때: 그 방의 탭으로 옮긴다. 방 ID는 분석 이벤트에 넣지 않는다 */
async function handlePushTarget(target) {
  if (typeof target !== 'string') return
  if (target === 'ip') {
    shareScope.setScope('ip')
    trackEvent('push_open', { target_kind: 'ip' })
  } else if (/^prv-(?:g-)?[0-9a-f]{24}$/.test(target)) {
    await privateRooms.hydrate()
    if (privateRooms.has(target)) shareScope.setScope(scopeForPrivateRoom(target))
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
  if (roomId && roomId === roomManager.globalRoomId.value) return t('shareScope.global')
  const r = roomId ? privateRooms.rooms.find((x) => x.roomId === roomId) : null
  if (!r) return t('shareScope.ip')
  if (isGroupRoomId(r.roomId)) return `'${roomDisplayName(privateRooms.rooms, r.roomId, t('group.unnamed'))}'`
  const peer = isValidIdentity(r.peer?.identity) ? identityName(r.peer.identity, t) : t('pair.unknownDevice')
  return `'${t('pair.tabTitle', { name: peer })}'`
}

async function receiveText(message) {
  const added = await textQueue.ingest(message)
  if (!added) return
  notification.showInfo(t('inRoom.textArrived', { where: roomWhere(message.roomId) }))
  arrival.onArrival({ kind: 'text', count: 1, sender: message.sender })
}

/**
 * 소켓 이벤트 리스너를 설정합니다.
 */
function setupSocketListeners() {
  cleanupOnMessage = socket.onMessage((message) => {
    if (!message || typeof message !== 'object') return
    if (message.type === 'private-left') {
      handlePrivateLeftMessage(message)
      return
    }
    // 폴더 공유 상태(실시간/오프라인): folderId로 파일을 찾으므로 roomId 검사 전에 처리한다
    if (message.type === 'folder-status') {
      applyFileMessage(message, fileManager)
      return
    }
    // 내가 들어간 방(ip, global, 내 1:1 방)이 아닌 roomId의 메시지는 무시한다
    if (!isMyRoom(message.roomId)) return
    // 하단 내비 배지: 내가 보낸 것이 아닌 새 텍스트·파일을 방별로 센다
    if ((message.type === 'text-shared' || message.type === 'file-uploaded') && !(message.sender?.socketId && message.sender.socketId === socket.mySocketId?.value)) {
      navUnread.bump(message.roomId, message.type === 'file-uploaded' && Array.isArray(message.files) ? message.files.length || 1 : 1)
    }
    if (message.type === 'room-open') {
      // QR을 찍은 휴대폰이 우리 1:1 방을 열었다: 나에게 온 것이면 PC도 그 방 탭으로 옮긴다
      if (message.to && message.to === socket.mySocketId?.value && privateRooms.has(message.roomId)) {
        shareScope.setScope(scopeForPrivateRoom(message.roomId))
      }
      return
    }
    if (message.type === 'file-uploaded' && hasEncFolder(message)) {
      // 그룹·1:1 방 폴더 공유: 암호화된 경로를 방 열쇠로 푼 뒤(못 풀면 낱개 파일로) 같은 경로로 처리한다
      resolveFolderMessage(message, (rid) => privateRooms.lockFor(rid)?.encKey || null).then(handleFileMessage).catch(() => {})
      return
    }
    handleFileMessage(message)
  })

  function handleFileMessage(message) {
    if (message.type === 'file-uploaded' || message.type === 'file-deleted' || message.type === 'files-cleared') {
      // 메시지에 담긴 정보만으로 로컬 목록을 갱신한다 — 업로드마다 전체 목록을 재조회하지 않는다.
      // 정보가 부족한 구버전 메시지('reload')일 때만 기존처럼 재조회한다.
      const action = applyFileMessage(message, fileManager)
      if (action === 'added') {
        notification.showInfo(t('inRoom.fileArrived', { where: roomWhere(message.roomId) }))
        if (message.type === 'file-uploaded') arrival.onArrival({ kind: 'file', count: Array.isArray(message.files) ? message.files.length || 1 : 1, sender: message.sender })
      } else if (action === 'reload' && roomManager.roomIds.value.length > 0) {
        notification.showInfo(t('inRoom.fileArrived', { where: roomWhere(message.roomId) }))
        fileManager.loadFilesFromRooms(roomManager.roomIds.value)
      }
    } else if (message.type === 'text-shared') {
      receiveText(message)
    } else if (message.type === 'text-removed') {
      // 다른 방의 텍스트를 지우는 메시지는 무시한다
      const target = textShare.sharedTexts.value.find((x) => x.id === message.textId)
      if (target && target.roomId === message.roomId) textShare.removeText(message.textId)
    } else if (message.type === 'texts-cleared') {
      textShare.clearTextsForRoom(message.roomId)
      notification.showInfo(t('inRoom.textsCleared', { where: roomWhere(message.roomId) }))
    }
  }

  // 인원수만 갱신한다. 예전 "현재 N명이 룸에 있습니다" 토스트는 어느 방인지 알 수 없고, 전체 공유에서는
  // 모르는 사람이 나갈 때마다 떠서 없앴다. 나감은 방 이름을 붙인 presence 토스트가 알린다
  cleanupUserLeft = socket.onUserLeft(() => {})
}

// ========================================
// 폴더 공유 (실험 플래그 뒤): 엔진은 composables/useFolderShare.js, 여기서는 기존 업로드·삭제 함수만 이어 준다
// ========================================
// 그룹·1:1 방 파일 목록의 암호화된 폴더 경로를 방 열쇠로 풀 수 있게 한다
fileManager.setFolderKeyResolver?.((rid) => privateRooms.lockFor(rid)?.encKey || null)
// 측정용 방 종류 (그룹·1:1 방은 group | private)
const folderRoomKind = (scope) => roomKindOfScope(scope, (sc) => isGroupRoomId(privateRoomIdOfScope(sc)))
const folderShare = useFolderShare({
  roomKindOf: folderRoomKind,
  getScope: () => shareScope.getScope(),
  getIpRoomId: () => roomManager.roomIdForScope('ip'),
  getRoomId: (scope) => roomManager.roomIdForScope(scope),
  // 재연결 뒤에도 그 그룹·1:1 방에 들어 있는지 (나갔거나 지워졌으면 공유를 끝낸다)
  isJoined: (roomId) => {
    const r = privateRooms.rooms.find((x) => x.roomId === roomId)
    return !!r && r.status !== 'left'
  },
  upload: (files, opts) => uploadFiles(files, opts.scope || 'ip', undefined, { folder: opts.folder, onResult: opts.onResult }),
  // 내용 지문 (ip 방: 평문 지문, 그룹·1:1 방: 방 열쇠 HMAC). 올릴 때 같은 값을 재사용한다(파일별 메모)
  contentHash: (file, { scope, roomId }) => roomHashOf(file, contentHashCtx(scope, roomId)),
  // 방의 현재 파일 중 지문이 있는 것: Map<h, [{fileName, folderId|null}]>
  roomHashes: (roomId) => {
    const map = new Map()
    for (const f of fileManager.files.value) {
      if (f.roomId !== roomId || !f.h) continue
      const list = map.get(f.h) || []
      list.push({ fileName: f.name, folderId: f.folder?.id || null })
      map.set(f.h, list)
    }
    return map
  },
  deleteFile: async (roomId, name) => {
    await fileManager.deleteFile(roomId, name)
    publishFileDeleted({ name, roomId })
  },
  listServerNames: async (roomId) => {
    const names = new Set()
    let token
    do {
      const res = await r2Service.loadFiles(roomId, { limit: 1000, continuationToken: token })
      for (const f of res.files) names.add(f.name)
      token = res.nextToken
    } while (token)
    return names
  },
  // 그룹·1:1 방은 루트 이름을 방 열쇠로 잠가(er) 보낸다. 서버는 평문 이름을 받지 않는다
  encryptRoot: async ({ roomId, root }) => {
    const lock = privateRooms.lockFor(roomId)
    return lock?.encKey ? makeFolderEr(lock.encKey, root) : null
  },
  register: (p) => socketService.emitWithAck('folder-register', p),
  unregister: (p) => socketService.emitWithAck('folder-unregister', p),
  canStart: () => (shareScope.getScope() === 'ip' && lockState.getLock('ip') ? 'LOCK_ON' : null),
  getDailyRemaining: () => null, // 서버에 남은 한도를 묻는 API가 아직 없다
  track: trackEvent
})
provide(FOLDER_SHARE_KEY, folderShare)
// 받기 폴더: 이 방의 파일을 내 폴더에 같은 구조로 저장 (탭이 열려 있는 동안만)
const receiveFolder = useReceiveFolder({
  roomKindOf: folderRoomKind,
  isMobile,
  getScope: () => shareScope.scope.value,
  getRoomId: () => activeRoomId.value,
  getFiles: () => fileManager.files.value,
  pick: async () => {
    try { return await window.showDirectoryPicker({ mode: 'readwrite' }) } catch (e) {
      if (e?.name === 'AbortError') return null
      throw e
    }
  },
  fetchToWriter: async (url, write) => {
    const res = await fetch(url)
    if (!res.ok || !res.body) throw new Error('DOWNLOAD_FAILED')
    const reader = res.body.getReader()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        await write(value)
      }
    } catch (e) {
      try { await reader.cancel() } catch { /* ignore */ }
      throw e
    }
  },
  prepareLocked: (f) => prepareLockedEntry({ roomId: f.roomId, id: f.name, lockState }),
  decryptToWriter: (entry, write) => decryptToWriter({ ...entry, write }),
  track: trackEvent
})
provide(RECEIVE_FOLDER_KEY, receiveFolder)
// 같은 네트워크 방을 알게 되면 지난번 공유를 이어 간다 (플래그가 꺼져 있으면 아무 일도 없다)
watch(() => roomManager.ipRoomId.value, (id) => { if (id) folderShare.restore() }, { immediate: true })

// ========================================
// 파일 및 클립보드 핸들러
// ========================================

async function handlePaste(event) {
  if (roomManager.roomIds.value.length === 0) return
  // textarea 등 입력 요소에 붙여넣을 때는 일반 입력으로 두고 자동 전송하지 않는다 (공유 버튼으로 전송)
  if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return

  const files = clipboard.extractFilesFromPaste(event)

  if (files.length > 0) {
    await uploadFiles(files)
  } else {
    const pastedText = event.clipboardData?.getData('text')
    if (pastedText && pastedText.trim()) {
      await handleAddText(pastedText.trim())
    }
  }
}

async function handleUploadFiles(files) {
  if (roomManager.roomIds.value.length === 0) return
  if (!files || files.length === 0) return

  await uploadFiles(files)
}

/** 내용 지문 문맥: global 은 보내지 않고, 비밀번호 잠금이 켜진 ip 방 파일은 평문 지문을 서버에 남기지 않는다 */
function contentHashCtx(scope, roomId, lock = null) {
  if (scope === 'global') return { kind: 'global' }
  if (isPrivateScope(scope)) return { kind: 'prv', hashKey: privateRooms.lockFor(roomId)?.hashKey || null }
  return lock ? { kind: 'global' } : { kind: 'ip' }
}

async function uploadFiles(files, scopeOverride, lockOverride, extra = {}) {
  if (roomManager.roomIds.value.length === 0) return false

  // scope를 지금 시점으로 고정한다. 확인창을 기다리는 동안 탭이 바뀌어도 이 전송은 고정된 scope의 룸으로만 간다.
  const targetScope = scopeOverride || shareScope.getScope()
  if (scopeOverride) {
    // 공유 시트에서 사용자가 범위를 직접 고른 경우가 곧 공개 범위 확인이다
    if (scopeOverride === 'global') publicGuard.markConfirmed()
  } else if (!(await publicGuard.ensure(targetScope))) {
    return false
  }
  const targetRoomId = roomManager.roomIdForScope(targetScope)

  if (!targetRoomId) {
    notification.showError(t('notification.shareRoomNotFound'))
    return false
  }

  const maxRoomSizeMB = import.meta.env.VITE_MAX_ROOM_SIZE_MB || 10240
  const MAX_ROOM_SIZE = maxRoomSizeMB * 1024 * 1024
  const totalUploadSize = files.reduce((sum, f) => sum + f.size, 0)
  const currentRoomSize = fileManager.roomSize(targetRoomId)

  if (currentRoomSize + totalUploadSize > MAX_ROOM_SIZE) {
    const currentSizeMB = (currentRoomSize / 1024 / 1024).toFixed(2)
    const uploadSizeMB = (totalUploadSize / 1024 / 1024).toFixed(2)
    notification.showError(
      t('notification.sizeLimitExceeded', { limit: formatSizeMB(maxRoomSizeMB), current: formatSizeMB(currentSizeMB), upload: formatSizeMB(uploadSizeMB) })
    )
    return false
  }

  // 배치 presign 1회 + 제한 병렬 업로드. 성공한 파일은 useFileManager가 목록에 바로 반영한다.
  // 진행 카드는 실제 전송이 시작된 파일에만 만든다 (거절/사전 실패 파일은 토스트만).
  const progress = createUploadProgress(notification)

  // 이 범위에 비밀번호 잠금이 켜져 있으면 이 기기에서 잠근 뒤 올린다 (확인창에서 방금 켠 경우 포함)
  // 1:1 방은 항상 방 키로 잠금 업로드한다. 일반(공개) 업로드 경로는 절대 쓰지 않는다
  const isPrv = isPrivateScope(targetScope)
  if (!isPrv && lockOverride === undefined && lockState.busy[targetScope] && !(await lockState.whenLockReady(targetScope))) {
    notification.showError(t('lock.errors.setFailed'))
    return false
  }
  // lockOverride: 수정 시트의 덮어쓰기 저장이 원본의 잠금 상태를 그대로 지키려고 넘긴다
  //   (잠긴 원본 → 원래 비밀번호 묶음으로 다시 잠금, 잠기지 않은 원본 → false 로 잠그지 않음). 1:1/그룹 방은 언제나 방 키.
  const lock = isPrv ? privateRooms.lockFor(targetRoomId) : (lockOverride !== undefined ? (lockOverride || null) : lockState.getLock(targetScope))
  if (isPrv && !lock) {
    notification.showError(t(isGroupRoomId(targetRoomId) ? 'group.noRoom' : 'pair.errors.noRoom'))
    return false
  }
  // 폴더 공유 업로드: 잠금과 함께 쓰지 않고, 파일마다 알리지 않고 묶어서(배치) 알린다
  const folderMode = !!extra.folder
  // 비밀번호 잠금이 켜진 ip 방은 막고, 그룹·1:1 방은 방 열쇠로 잠금 업로드하며 허용한다
  if (folderMode && lock && !isPrv) return false
  const target = publishTargetForScope(targetScope)
  const uploadedForMeta = [] // 측정용: 이름·크기만 잠깐 들고 있다가 범주로만 바꿔 보낸다
  const folderBatch = [] // 폴더 공유: 올라간 파일 알림 묶음

  const hashCtx = contentHashCtx(targetScope, targetRoomId, isPrv ? null : lock)
  const summary = await fileManager.uploadFiles(targetRoomId, files, {
    lock,
    ...(hashCtx.kind === 'global' ? {} : { hashOf: (file) => roomHashOf(file, hashCtx) }),
    ...(folderMode ? { folder: extra.folder } : {}),
    onQueue: (file, handle) => progress.queue(file, handle),
    onStart: (file) => progress.start(file),
    onCancel: (file, info) => progress.cancelled(file, info),
    onProgress: (file, percent, extra) => progress.progress(file, percent, extra),
    onComplete: (file, result) => {
      try { uploadedForMeta.push({ name: file?.name, size: file?.size }) } catch { /* 측정 전용 */ }
      if (folderMode) {
        const f = extra.folder(file)
        const plainFolder = { id: f.id, path: f.path, root: f.root || f.path[0], status: 'live' }
        extra.onResult?.(file, result)
        const uploader = socket.getSelfSender()
        if (result.locked) {
          // 그룹·1:1 방: 원본이 바뀌거나 지워질 때 지울 수 있게 삭제 키·이름을 기억한다. 알림에는 url·평문 경로·원래 이름을 싣지 않는다
          lockState.rememberName(targetRoomId, result.fileName, result.originalName)
          lockState.rememberDeleteKey(targetRoomId, result.fileName, result.deleteKey)
          folderBatch.push({
            fileName: result.fileName,
            locked: true,
            size: result.size,
            created: result.created,
            ...(result.h ? { h: result.h } : {}),
            ...(result.ep ? { folder: { id: f.id, ep: result.ep, status: 'live' } } : {})
          })
          fileManager.addFile({ name: result.fileName, locked: true, size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}), ...(result.ep ? { folder: plainFolder } : {}) })
        } else {
          folderBatch.push({ fileName: result.fileName, url: result.url, size: result.size, created: result.created, ...(result.h ? { h: result.h } : {}), folder: plainFolder })
          fileManager.addFile({ name: result.fileName, url: result.url, size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}) })
        }
        progress.complete(file)
        return
      }
      // size/created를 함께 보내 수신 측이 목록을 재조회하지 않고 바로 추가할 수 있게 한다
      try {
        if (isPrv && !result.locked) return
        socket.publishMessage(result.locked
          ? {
              // 잠긴 파일: 공개 URL·원래 이름은 보내지 않는다
              type: 'file-uploaded',
              locked: true,
              fileName: result.fileName,
              size: result.size,
              created: result.created,
              ...(result.h ? { h: result.h } : {}),
              roomId: targetRoomId
            }
          : {
              type: 'file-uploaded',
              fileName: result.fileName,
              url: result.url,
              size: result.size,
              created: result.created,
              ...(result.h ? { h: result.h } : {}),
              roomId: targetRoomId
            }, target)
      } catch (error) {
        console.warn('[App] 업로드 알림 전송 실패 (파일은 업로드됨):', error)
      }

      // 내가 올린 파일에 내 이름표를 붙인다 (목록 재조회 없이도 "나"로 표시)
      if (result.locked) {
        lockState.rememberName(targetRoomId, result.fileName, result.originalName)
        lockState.rememberDeleteKey(targetRoomId, result.fileName, result.deleteKey)
      }
      const uploader = socket.getSelfSender()
      // 보낸 사람 표시를 못 만들어도 내 파일은 목록에 넣는다
      const own = { size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}) }
      fileManager.addFile(result.locked ? { name: result.fileName, locked: true, ...own } : { name: result.fileName, url: result.url, ...own })

      progress.complete(file)
    },
    onError: (file, error) => progress.fail(file, error),
    onResume: () => notification.showInfo(t('notification.uploadResumed'))
  })

  if (folderMode) {
    // file-uploaded 한 통에 최대 50개. 받는 쪽 applyFileMessage 가 파일별 folder 를 보존한다
    for (let i = 0; i < folderBatch.length; i += 50) {
      try {
        socket.publishMessage({ type: 'file-uploaded', roomId: targetRoomId, files: folderBatch.slice(i, i + 50) }, target)
      } catch (error) {
        console.warn('[App] 폴더 업로드 알림 전송 실패 (파일은 업로드됨):', error)
      }
    }
    return summary.successCount > 0
  }

  if (summary.successCount > 0) {
    // GA4 주요 이벤트: 실제로 업로드에 성공한 파일 수만 집계한다
    const viaParam = extra.via === 'edit' ? { via: 'edit' } : {}
    if (isPrv) setTimeout(() => syncFileList(0), 1500)
    if (isPrv) trackEvent('private_upload', { file_count: summary.successCount, ...viaParam })
    else trackEvent('file_upload', { file_count: summary.successCount, scope: targetScope, ...viaParam })
    trackUploadFileInfo(uploadedForMeta, isPrv ? 'prv' : targetScope, trackEvent, viaParam)
    notification.showSuccess(t('notification.uploadComplete', { count: summary.successCount }))
    nextTime.markSuccess('upload', isPrv ? 'prv' : targetScope)
  }
  return summary.successCount > 0
}

/** 룸 ID에 해당하는 발행 대상 ('global' | 'ip' | 비공개 roomId) */
function scopeForRoom(roomId) {
  return publishTargetForRoom(roomId)
}

/** 같은 룸의 다른 클라이언트가 목록을 재조회하지 않고 삭제를 반영하도록 알린다 */
function publishFileDeleted(file) {
  try {
    socket.publishMessage({ type: 'file-deleted', fileName: file.name, roomId: file.roomId }, scopeForRoom(file.roomId))
  } catch (error) {
    console.warn('[App] 삭제 알림 전송 실패 (파일은 삭제됨):', error)
  }
}

async function handleCopyImage(imageUrl) {
  notification.showInfo(t('notification.copying'))
  const result = await clipboard.copyImage(imageUrl)
  if (result.success) {
    notification.showSuccess(t('file.copied'))
  } else {
    const file = fileManager.files.value.find(f => f.url === imageUrl) || { name: '', url: imageUrl }
    await openFileInNewTab(file)
    notification.showInfo(t('notification.openedNewTab'))
  }
}

// ========================================
// 파일 다운로드 핸들러
// ========================================

// ========================================
// 한글·오피스 파일 수정 시트: 방 파일을 이 페이지 안에서 편집기 iframe 으로 수정하고 방에 다시 올린다 (수정을 누를 때까지 아무것도 불러오지 않는다)
// ========================================
const FileEditSheet = defineAsyncComponent(() => import('./components/FileEditSheet.vue'))
const editSheet = ref(null)

function onSelectScope(scope) {
  if (scope !== shareScope.scope.value) trackEvent('room_switch', { to: editRoomKind(scope) })
  shareScope.setScope(scope)
}

// 수정 측정용 방 종류 (global | ip | private | group)
function editRoomKind(scope) {
  if (isPrivateScope(scope)) return isGroupRoomId(privateRoomIdOfScope(scope)) ? 'group' : 'private'
  return scope === 'global' || scope === 'ip' ? scope : 'other'
}

// trigger: 'name'(파일 이름 클릭) | 'menu'(카드 메뉴의 수정)
async function handleEditFile(file, trigger) {
  const { createEditRoomHooks } = await import('./services/editRoom.js')
  editSheet.value = {
    file,
    // 공유 범위('prv:<roomId>')를 넘긴다. App 의 scopeForRoom 은 알림 대상(roomId 그대로)이라 그룹·1:1 방 저장이 실패했다
    scope: roomManager.scopeForRoom(file.roomId),
    nameHint: file.locked ? (lockState.nameFor(file.roomId, file.name) || '') : file.name,
    hooks: makeEditHooks(createEditRoomHooks),
    meta: { trigger: trigger === 'name' ? 'name' : 'menu', roomKind: editRoomKind(roomManager.scopeForRoom(file.roomId)) },
  }
}

function makeEditHooks(createEditRoomHooks) {
  return createEditRoomHooks({
    lockState,
    files: () => fileManager.files.value,
    upload: (f, scope, lock) => uploadFiles([f], scope, lock, { via: 'edit' }), // 수정 저장은 file_upload 에 via:'edit' 를 붙여 일반 업로드와 구분한다
    remove: async (f) => { await fileManager.deleteFile(f.roomId, f.name); publishFileDeleted(f) },
    isPrivate: (scope) => isPrivateScope(scope),
    shareText: (text, scope) => handleAddText(text, scope),
  })
}

async function handleDownloadFile(file) {
  const downloadId = crypto.randomUUID()
  notification.addUpload(downloadId, file.name)

  const result = await download.downloadFile(file)

  if (result.success) {
    notification.completeUpload(downloadId)
    setTimeout(() => {
      notification.removeUpload(downloadId)
    }, 1500)
    trackEvent('file_download', withVia({ file_count: 1 }, [file]))
    notification.showSuccess(t('file.downloadComplete'))
    nextTime.markSuccess('download', scopeForRoom(file.roomId))
  } else {
    reportError('download', result.error)
    notification.failUpload(downloadId, t('errors.downloadUser'))
    setTimeout(() => {
      notification.removeUpload(downloadId)
    }, 5000)
    notification.showError(t('errors.downloadUser'))
  }
}

// 여러 파일 받기: 작은 파일은 ZIP 하나로, 200MB 넘는 파일은 하나씩 (2건 이상이면 목록 시트)
// 측정용: 지금 받는 묶음 (폴더 공유에서 온 파일인지 via 로 구분한다)
let multiFiles = []
const multiDownload = useMultiDownload({
  download,
  t,
  notification,
  // 방 파일은 잠겨 있다: 이름은 이 기기에서 풀고, 각 파일은 받기 직전에 60초 주소·키를 받아 이 기기에서 푼다
  resolveNames: (files) => Promise.all(files.map(async (f) =>
    f.locked ? { ...f, zipName: await lockedNameOf({ roomId: f.roomId, id: f.name, lockState }) } : f
  )),
  getLockedEntry: (f) => prepareLockedEntry({ roomId: f.roomId, id: f.name, lockState }),
  downloadLockedFile: async (f) => {
    try {
      await openLockedFile({ roomId: f.roomId, id: f.name, lockState, download: true })
      return { success: true }
    } catch (error) {
      console.error('[App] 방 파일 받기 실패:', error?.code || error)
      return { success: false, error }
    }
  },
  onSuccess: (count, method) => {
    // GA4 주요 이벤트: ZIP은 다 받은 파일 수, 하나씩 받기는 브라우저에 넘긴 파일 수
    trackEvent('file_download', withVia({ file_count: count, method }, multiFiles))
    nextTime.markSuccess('download', shareScope.scope.value)
  },
})

// 여러 파일 받기 창이 열리면 이미 떠 있던 안내도 숨긴다 (창 버튼을 가리지 않게)
watch(() => multiDownload.sheet.value, (sheet) => { if (sheet) nextTime.hide() })

async function handleDownloadParallel(files) {
  if (!files || files.length === 0) return
  multiFiles = files
  await multiDownload.start(files)
}

async function handleCopySelectedToClipboard(files) {
  if (!files || files.length === 0) return

  if (files.length > 1) {
    notification.showInfo(t('notification.copyFirstOnly'))
  } else {
    notification.showInfo(t('notification.copyingToClipboard'))
  }

  const result = await download.copyFilesToClipboard(files)

  if (result.success) {
    if (result.totalCount > 1) {
      notification.showSuccess(
        t('notification.copiedWithCount', { name: files[0].name, total: result.totalCount })
      )
    } else {
      notification.showSuccess(t('file.copied'))
    }
  } else {
    notification.showError(t('file.copyFailed'))
  }
}

// ========================================
// 텍스트 공유 핸들러
// ========================================

/** @returns {Promise<boolean>} 실제로 공유했으면 true (취소/빈 입력/실패는 false) */
async function handleAddText(content, scopeOverride) {
  if (roomManager.roomIds.value.length === 0) return false
  if (!content || !String(content).trim()) return false

  // scope 고정 (확인창 대기 중 scope 변경 방지)
  const targetScope = scopeOverride || shareScope.scope.value
  if (scopeOverride) {
    if (scopeOverride === 'global') publicGuard.markConfirmed()
  } else if (!(await publicGuard.ensure(targetScope))) {
    return false
  }
  const targetRoomId = roomManager.roomIdForScope(targetScope)
  if (!targetRoomId) return false

  // 1:1 방: 방 키로 암호화한 enc만 보낸다 (평문 content 없음)
  // 같은 네트워크·전체 공유: 그 범위 잠금이 켜져 있으면 잠금 키로 암호화해 보낸다 (서버가 10분 보관)
  const isPrv = isPrivateScope(targetScope)
  // 잠금을 막 켜서 키를 만드는 중이면 끝날 때까지 기다린다. 어떤 경우에도 잠금이 켜진 채 평문으로 보내지 않는다
  if (!isPrv && lockState.busy[targetScope] && !(await lockState.whenLockReady(targetScope))) {
    notification.showError(t('lock.errors.setFailed'))
    return false
  }
  const scopeLock = isPrv ? null : lockState.getLock(targetScope)
  let enc = null
  let sealed = null
  try {
    if (isPrv) enc = await privateRooms.encryptFor(targetRoomId, content.trim())
    else if (scopeLock) sealed = await textQueue.sealForScope(scopeLock, targetRoomId, content.trim())
  } catch (error) {
    console.warn('[App] 텍스트 암호화 실패:', error)
    notification.showError(isPrv ? t(isGroupRoomId(targetRoomId) ? 'group.noRoom' : 'pair.errors.noRoom') : t('lock.errors.setFailed'))
    return false
  }

  const newText = textShare.addText(content, targetRoomId)
  if (!newText) return false
  if (sealed) {
    newText.locked = true
    newText.salt = sealed.lock.salt
    // 보관 취소용 삭제 키 (이 기기 메모리에만)
    lockState.rememberDeleteKey(targetRoomId, newText.id, sealed.deleteKey)
  }

  // 내가 보낸 텍스트에는 내 이름표를 붙인다 ("나"로 표시)
  const self = socket.getSelfSender()
  if (self) newText.sender = self

  const base = { type: 'text-shared', textId: newText.id, timestamp: newText.timestamp, roomId: targetRoomId }
  const message = isPrv
    ? { ...base, enc }
    : sealed
      ? { ...base, locked: true, lock: sealed.lock, enc: sealed.enc }
      : { ...base, content: newText.content }
  const target = publishTargetForScope(targetScope)
  let res = { success: true }
  try {
    if (typeof socket.publishWithAck === 'function') res = await socket.publishWithAck(message, target)
    else socket.publishMessage(message, target)
  } catch (error) {
    console.warn('[App] 텍스트 전송 실패:', error)
    textShare.removeText(newText.id)
    notification.showError(t('notification.connectFailed'))
    return false
  }
  if (res?.success === false) {
    // 속도 제한 등으로 서버가 받지 않았다: 아무에게도 가지 않았으므로 입력을 남긴다
    textShare.removeText(newText.id)
    notification.showError(res.code === 'RATE_LIMITED' ? t('text.rateLimited') : t('notification.connectFailed'))
    return false
  }

  if (isPrv) trackEvent('private_text', textMetaParams(content.trim(), false))
  else trackEvent('text_share', { scope: targetScope, locked: !!sealed, ...textMetaParams(content.trim(), !!sealed) })
  nextTime.markSuccess('text', isPrv ? 'prv' : targetScope)

  // 보관 결과: 크기 초과·서버 보관함 가득이면 지금 열린 기기에만 갔다고 알린다 (구버전 백엔드는 이유가 없어 크기로 판단)
  const tooLarge = res?.notStored === 'TOO_LARGE' ||
    (!res?.expiresAt && textQueue.supported.value !== false && textBytes(newText.content) > TEXT_QUEUE_MAX_BYTES)
  if (tooLarge || res?.notStored === 'FULL') {
    textQueue.markNotStored(newText.id, tooLarge ? 'TOO_LARGE' : 'FULL')
    notification.showInfo(tooLarge ? t('text.tooLargeToast') : t('text.notKeptFull'))
    return true
  }
  if (res?.expiresAt) {
    const entry = textShare.sharedTexts.value.find((x) => x.id === newText.id)
    if (entry && !entry.expiresAt) entry.expiresAt = res.expiresAt
  }
  if (res?.evicted?.length) {
    // 보낸 쪽 몫을 넘어 내 가장 오래된 보관분이 밀려났다
    textQueue.markEvicted(res.evicted)
    notification.showInfo(t('text.quotaEvicted', { count: isPrv ? TEXT_QUEUE_SENDER_QUOTA * 2 : TEXT_QUEUE_SENDER_QUOTA }))
    return true
  }

  notification.showSuccess(t('text.shared'))
  return true
}

/** 텍스트 탭의 직접 입력 공유. 결과를 done(ok)으로 돌려줘 성공 시에만 입력을 비운다 */
/** #/send?t= 링크로 채운 텍스트 (RoomScreen → TextShareBox 입력란) */
const prefillText = ref('')
let prefillPending = false

/** 입력란을 채운다(전송 안 함). 같은 텍스트가 다시 와도 감시자가 반응하도록 한 번 비웠다가 넣는다 */
async function applySendLink(text) {
  if (!text || currentRoute.value.type !== 'home') return
  prefillText.value = ''
  await nextTick()
  prefillText.value = text
  prefillPending = true
  trackEvent('send_link_open', { chars: text.length })
}

/** 이미 열린 탭에서 #/send?t= 로 바뀐 경우 (index.html이 가로채 cs-send-link 이벤트를 보낸다) */
function onSendLinkEvent() {
  applySendLink(consumePendingSendLink())
}

async function handleShareText({ content, done }) {
  let ok = false
  try {
    ok = await handleAddText(content)
    if (ok && prefillPending) {
      prefillPending = false
      trackEvent('send_link_share', { chars: content.length })
    }
  } finally {
    done?.(ok)
  }
}

// ── 글 삭제 되돌리기: 내 화면에서는 바로 숨기고, 5초 안에 실행 취소하지 않으면 서버·다른 기기에서도 지운다 ──
const UNDO_MS = 5000
const undoToast = ref(null)
let pendingDelete = null

function endPendingDelete(p) {
  clearTimeout(p.timer)
  pendingDelete = null
  undoToast.value = null
  hiddenTextIds.value = new Set()
}

/** 대기 중인 삭제를 즉시 실제로 실행한다 */
function commitPendingDelete() {
  const p = pendingDelete
  if (!p) return
  endPendingDelete(p)
  Promise.resolve(p.commit()).catch((error) => console.warn('[App] 텍스트 삭제 실패:', error))
}

/** 실행 취소: 숨긴 글을 그대로(원래 자리·순서) 다시 보이고, 서버에는 아무 요청도 보내지 않는다 */
function undoPendingDelete() {
  if (pendingDelete) endPendingDelete(pendingDelete)
}

function startPendingDelete(ids, message, commit) {
  commitPendingDelete()
  const p = { commit, timer: null }
  p.timer = setTimeout(() => { if (pendingDelete === p) commitPendingDelete() }, UNDO_MS)
  pendingDelete = p
  hiddenTextIds.value = new Set(ids)
  undoToast.value = { message, label: t('notification.undo') }
}

onUnmounted(() => {
  // 대기 중에 페이지를 닫으면 삭제는 일어나지 않는다
  if (pendingDelete) { clearTimeout(pendingDelete.timer); pendingDelete = null }
})

async function handleRemoveText(textId) {
  if (roomManager.roomIds.value.length === 0) return

  const target = textShare.sharedTexts.value.find((x) => x.id === textId)
  if (!target) return
  const roomId = target.roomId
  startPendingDelete([textId], t('notification.textRemoved'), async () => {
    // 보관 중이면 서버 대기열에서도 지운다. 지울 증명이 없으면(남이 잠근 텍스트) 이 기기 목록에서만 뺀다
    const res = await textQueue.removeFromServer(roomId, { textIds: [textId] })
    const removed = textShare.removeText(textId)
    if (!removed || res?.forbidden?.includes(textId)) return
    socket.publishMessage({ type: 'text-removed', textId, roomId: removed.roomId }, publishTargetForRoom(removed.roomId))
  })
}

/** 보관 취소: 서버에서 지우고 다른 기기 목록에서도 사라지게 한다 */
async function handleCancelQueuedText(textId) {
  const target = textShare.sharedTexts.value.find((x) => x.id === textId)
  if (!target) return
  const res = await textQueue.removeFromServer(target.roomId, { textIds: [textId] })
  if (!res?.deleted?.includes(textId)) {
    notification.showError(t('text.cancelFailed'))
    return
  }
  textShare.removeText(textId)
  try {
    socket.publishMessage({ type: 'text-removed', textId, roomId: target.roomId }, publishTargetForRoom(target.roomId))
  } catch (error) {
    console.warn('[App] 보관 취소 알림 전송 실패 (서버에서는 삭제됨):', error)
  }
  trackEvent('text_queue_cancel')
  notification.showInfo(t('text.keepCancelled'))
}

/** 보관되지 않은(너무 큰) 텍스트를 .txt 파일로 올린다. 파일은 하루 보관된다 */
async function handleSendTextAsFile(textId) {
  const target = textShare.sharedTexts.value.find((x) => x.id === textId)
  if (!target || typeof target.content !== 'string') return
  const d = new Date(target.timestamp || Date.now())
  const pad = (n) => String(n).padStart(2, '0')
  const name = `text-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.txt`
  trackEvent('text_as_file')
  await uploadFiles([new File([target.content], name, { type: 'text/plain' })])
}

/** 잠긴 텍스트를 비밀번호로 푼다. 결과는 done({ok, code?, remaining?})으로 카드에 돌려준다 */
async function handleUnlockText({ id, password, done }) {
  try {
    await textQueue.unlockWithPassword(id, password)
    trackEvent('text_unlock')
    done?.({ ok: true })
  } catch (error) {
    done?.({ ok: false, code: error?.code, remaining: error?.remaining })
  }
}

async function handleClearAllTexts() {
  if (roomManager.roomIds.value.length === 0) return

  const targetScope = publishTargetForScope(shareScope.scope.value)
  const targetRoomId = activeRoomId.value
  if (!targetRoomId) return

  const ids = textShare.sharedTexts.value.filter((x) => x.roomId === targetRoomId).map((x) => x.id)
  startPendingDelete(ids, t('notification.textsCleared'), async () => {
    // 서버 대기열도 함께 지운다 (1:1 방은 모두, 공개 범위는 지울 증명이 있는 잠긴 텍스트만)
    await textQueue.removeFromServer(targetRoomId, { all: true })
    textShare.clearTextsForRoom(targetRoomId)
    socket.publishMessage({ type: 'texts-cleared', roomId: targetRoomId }, targetScope)
  })
}

async function handleCopyText(textId) {
  const result = await textShare.copyTextToClipboard(textId)
  if (result.success) {
    notification.showSuccess(t('file.copied'))
    nextTime.markSuccess('copy', shareScope.scope.value)
  } else {
    notification.showError(t('file.copyFailed'))
  }
}


async function handlePasteContent() {
  if (roomManager.roomIds.value.length === 0) return

  try {
    const clipboardItems = await navigator.clipboard.read()

    for (const item of clipboardItems) {
      const imageType = item.types.find(type => type.startsWith('image/'))
      if (imageType) {
        const blob = await item.getType(imageType)
        const file = new File([blob], `clipboard-image-${Date.now()}.png`, { type: imageType })
        await uploadFiles([file])
        return
      }

      if (item.types.includes('text/plain')) {
        const blob = await item.getType('text/plain')
        const text = await blob.text()
        if (text && text.trim()) {
          await handleAddText(text.trim())
        }
        return
      }
    }

    notification.showInfo(t('clipboard.empty'))
  } catch (error) {
    try {
      const text = await navigator.clipboard.readText()
      if (text && text.trim()) {
        await handleAddText(text.trim())
      } else {
        notification.showInfo(t('clipboard.empty'))
      }
    } catch (textError) {
      console.error('[App] 클립보드 읽기 실패:', textError)
      notification.showError(t('clipboard.permissionDenied'))
    }
  }
}

async function handleDeleteFile(file) {
  if (!file?.roomId) return

  try {
    await fileManager.deleteFile(file.roomId, file.name)
    publishFileDeleted(file)
    const shownName = file.locked ? (lockState.nameFor(file.roomId, file.name) || t('lock.lockedFile')) : file.name
    notification.showSuccess(t('notification.deleted', { name: shownName }))
  } catch (error) {
    // 잠긴 파일(비밀번호를 아는 사람만 삭제)·시도 초과는 이미 할 일을 알려 주는 문구라 그대로
    const known = error?.code === 'LOCKED_OUT' || error?.status === 403
    if (!known) reportError('delete', error)
    notification.showError(known ? error.message : t('errors.deleteUser'))
  }
}

// 좁은 화면(모바일 셸)에서는 window.confirm 대신 앱 확인 시트, 그 밖에는 기존 window.confirm
const confirmSheet = ref(null)
let confirmResolve = null
function askConfirm(kind, count, legacyText, names = [], extra = {}) {
  return new Promise((resolve) => {
    confirmResolve?.(false)
    confirmResolve = resolve
    confirmSheet.value = {
      title: t(kind === 'clear' ? 'mobile.confirmClearTitle' : 'mobile.confirmDeleteTitle'),
      body: extra.body ? extra.body : kind === 'delete' && names.length > 0 && names.length <= 3 ? t('mobile.confirmDeleteBodyNames', { names: names.join(', '), n: count }) : t(kind === 'clear' ? 'mobile.confirmClearBody' : 'mobile.confirmDeleteBody', { n: count }),
      ok: t(kind === 'clear' ? 'mobile.confirmClearOk' : 'mobile.confirmDeleteOk'),
      cancel: t('mobile.confirmCancel')
    }
  })
}
function answerConfirm(ok) {
  confirmSheet.value = null
  const r = confirmResolve
  confirmResolve = null
  r?.(ok)
}

async function handleDeleteSelected(files) {
  if (!files || files.length === 0) return

  // 실제 이름을 모르는 파일(아직 풀지 않은 잠긴 파일)은 해시 대신 "잠긴 파일"로 부른다
  const { known, unknown } = deleteConfirmNames(files, lockState.nameFor)
  let body
  if (unknown > 0 && files.length <= 3) {
    const list = [...known, t('mobile.lockedFilesCount', { n: unknown })].join(', ')
    body = t('mobile.confirmDeleteBodyList', { list })
  }
  if (!(await askConfirm('delete', files.length, t('notification.confirmDeleteSelected', { count: files.length }), known.length === files.length ? known : [], { body }))) return
  // 확인 창은 이미 닫혔다: 진행 중임을 알림으로 보여 준다
  notification.showInfo(t('mobile.deleting'))

  let successCount = 0
  let failCount = 0

  for (const file of files) {
    try {
      await fileManager.deleteFile(file.roomId, file.name)
      publishFileDeleted(file)
      successCount++
    } catch (error) {
      failCount++
      console.error(`[App] 파일 삭제 실패: ${file.name}`, error)
    }
  }

  if (successCount > 0) {
    notification.showSuccess(t('notification.deleteCountDone', { count: successCount }))
  }
  if (failCount > 0) {
    notification.showError(t('notification.deleteCountFailed', { count: failCount }))
  }
}

async function handleClearStorage() {
  const targetRoomId = activeRoomId.value
  if (!targetRoomId) return

  // 서버는 잠긴 파일을 남긴다: 공개 파일만 센다
  const inRoom = (fileManager.files.value || []).filter((f) => f.roomId === targetRoomId)
  const lockedCount = inRoom.filter((f) => f.locked).length
  const clearCount = inRoom.length - lockedCount
  if (clearCount === 0 && lockedCount > 0) {
    notification.showInfo(t('mobile.clearNothing'))
    return
  }
  const clearBody = lockedCount > 0 ? t('mobile.confirmClearBodyLocked', { n: clearCount, m: lockedCount }) : undefined
  if (!(await askConfirm('clear', clearCount, t('notification.confirmClearStorage'), [], { body: clearBody }))) return

  try {
    const res = await fileManager.deleteAllFiles(targetRoomId)
    const deleted = typeof res?.deletedCount === 'number' ? res.deletedCount : clearCount
    try {
      socket.publishMessage({ type: 'files-cleared', roomId: targetRoomId }, scopeForRoom(targetRoomId))
    } catch (publishError) {
      console.warn('[App] 초기화 알림 전송 실패 (파일은 삭제됨):', publishError)
    }
    notification.showSuccess(lockedCount > 0 ? t('mobile.clearDoneLocked', { n: deleted, m: lockedCount }) : t('mobile.clearDone', { n: deleted }))
  } catch (error) {
    console.error('[App] 저장소 초기화 실패:', error)
    notification.showError(t('notification.clearFailed'))
  }
}

async function handleLoadMore() {
  try {
    await fileManager.loadMore({ limit: FILE_PAGE_SIZE })
    console.log('[App] 추가 파일 로드 완료')
  } catch (error) {
    console.error('[App] 추가 파일 로드 실패:', error)
    notification.showError(t('notification.loadMoreFailed'))
  }
}

// ========================================
// 라이프사이클 훅
// ========================================

// 모바일 Share Sheet 확인 시트 상태
const isShareConfirmOpen = ref(false)
const shareConfirmSummary = ref({ fileCount: 0, hasText: false })
let shareConfirmResolve = null

/**
 * 확인 시트를 열고 사용자가 scope를 고르거나 취소할 때까지 대기한다.
 * 취소 시 null을 resolve한다.
 */
function requestShareConfirmation(fileCount, hasText) {
  shareConfirmSummary.value = { fileCount, hasText }
  isShareConfirmOpen.value = true
  return new Promise((resolve) => {
    shareConfirmResolve = resolve
  })
}

function handleShareConfirm(scope) {
  isShareConfirmOpen.value = false
  shareConfirmResolve?.(scope)
  shareConfirmResolve = null
}

function handleShareCancel() {
  isShareConfirmOpen.value = false
  shareConfirmResolve?.(null)
  shareConfirmResolve = null
}

/**
 * Service Worker에서 공유 데이터를 가져와 확인 시트를 거쳐 업로드/텍스트 공유 처리
 */
async function handleShareTargetData() {
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
    console.warn('[App] Service Worker not ready for share target')
    return
  }

  try {
    const data = await new Promise((resolve, reject) => {
      const channel = new MessageChannel()
      const timeout = setTimeout(() => reject(new Error('SW timeout')), 3000)

      channel.port1.onmessage = (event) => {
        clearTimeout(timeout)
        resolve(event.data?.data || null)
      }

      navigator.serviceWorker.controller.postMessage(
        { type: 'GET_SHARE_DATA' },
        [channel.port2]
      )
    })

    if (!data) {
      console.log('[App] No share data from SW')
      return
    }

    const fileList = data.files && data.files.length > 0 ? Array.from(data.files) : []
    const textParts = [data.title, data.text, data.url].filter(Boolean)
    const combinedText = textParts.join('\n').trim()

    if (fileList.length === 0 && !combinedText) {
      console.log('[App] Share target 데이터에 파일/텍스트가 없어 확인 시트를 생략')
      return
    }

    const scope = await requestShareConfirmation(fileList.length, Boolean(combinedText))
    if (!scope) {
      console.log('[App] 사용자가 공유를 취소함')
      return
    }

    // 고른 곳(방·전체 공유 등)으로 화면도 옮긴다. 안 그러면 파일은 방에 올라가는데 화면은 같은 네트워크 탭에 남는다
    if (shareScope.scope.value !== scope) shareScope.setScope(scope)

    if (fileList.length > 0) {
      await uploadFiles(fileList, scope)
    }

    if (combinedText) {
      await handleAddText(combinedText, scope)
    }
  } catch (error) {
    console.error('[App] Share target 처리 실패:', error)
  }
}

// QR로 이미 있는 1:1 방을 연 휴대폰이 PC에게 "이 방 탭을 열어줘"라고 알린다.
// 휴대폰이 막 방에 다시 들어가는 중이면 서버가 거절(비회원)하므로 1초 간격으로 몇 번 다시 보낸다.
const ROOM_OPEN_RETRIES = 5
async function notifyRoomOpen(roomId, toSocketId) {
  if (!roomId || !toSocketId || typeof socket.publishWithAck !== 'function') return
  for (let i = 0; i < ROOM_OPEN_RETRIES; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1000))
    try {
      const res = await socket.publishWithAck({ type: 'room-open', roomId, to: toSocketId }, roomId)
      if (res?.success) return
    } catch { /* 소켓 미연결: 다시 시도 */ }
  }
}

// QR을 찍고 들어온 쪽: 같은 네트워크면 그대로, 다른 네트워크면 QR 증명을 붙여 연결 요청을 저절로 보낸다
const qrArrival = useQrArrival({
  getIpDevices: () => socket.ipRoomDevices.value,
  getGlobalDevices: () => socket.globalRoomDevices.value,
  getMySocketId: () => socket.mySocketId?.value ?? null,
  getMyKey: myPresenceKey,
  getPairStates: () => pairFlow.pairStates.value,
  getSessions: () => pairFlow.sessions.value,
  getRoomIds: async () => {
    await privateRooms.hydrate()
    return privateRooms.rooms.filter((r) => r.status !== 'left').map((r) => r.roomId)
  },
  invite: (device, opts) => pairFlow.invite(device, opts),
  openRoom: (roomId) => shareScope.setScope(scopeForPrivateRoom(roomId)),
  notifyRoomOpen,
  notify: notification,
  t,
  track: trackEvent,
})
watch([() => socket.ipRoomDevices.value, () => socket.globalRoomDevices.value, () => socket.mySocketId?.value], () => qrArrival.update())
// 끝난 세션은 곧바로 목록에서 치워지므로 바뀌는 즉시 본다
watch(() => pairFlow.sessions.value, () => qrArrival.update(), { flush: 'sync' })
function takeQrCode() {
  const h = window.__csQrCode
  window.__csQrCode = undefined
  const link = parseQrLink(h)
  if (link) qrArrival.start(link)
}
const onQrCodeEvent = () => takeQrCode()
// 방 탭 QR: 지금 보고 있는 방의 꼬리표를 QR에 담는다
watch(() => privateRoomIdOfScope(shareScope.scope.value), (id) => qrHost.setRoom(id), { immediate: true })

/** 방 탭 QR 스캔 결과: 그룹 초대·QR 링크면 기존 입장 흐름으로 잇는다 */
function handleScanResult(text) {
  const raw = String(text || '')
  const at = raw.indexOf('#')
  const hash = at >= 0 ? raw.slice(at) : ''
  if (hash.startsWith('#/pv?')) {
    const inv = parseInvite(hash)
    if (inv) { groupRooms.acceptInvite(inv); return }
  }
  const link = hash ? parseQrLink(hash) : null
  if (link) { qrArrival.start(link); return }
  notification.showError(t('mobile.scanUnknown'))
}

/** 이미 열린 탭에서 주소의 # 뒤만 #/pv?... 로 바뀐 경우 (index.html이 옮겨 두고 이벤트로 알린다) */
function onGroupInviteEvent() {
  const h = window.__csGroupInvite
  window.__csGroupInvite = undefined
  if (h) groupRooms.acceptInvite(parseInvite(h))
}

/**
 * 전체 공유 QR(?open=global)로 열렸으면 이번 방문만 전체 공유 탭으로 연다.
 * 저장하지 않으므로 새로고침하면 기억된 탭으로 돌아가고, 첫 전송 확인(publicGuard)도 그대로 거친다.
 */
function applyGlobalQrArrival() {
  const params = new URLSearchParams(window.location.search)
  if (params.get('open') !== 'global') return
  shareScope.setScope('global', { remember: false })
  params.delete('open')
  const qs = params.toString()
  window.history.replaceState(window.history.state, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash)
  notification.showInfo(t('globalQr.arrived'))
  trackEvent('global_qr_arrive')
}

onMounted(async () => {
  // 잠긴 파일 링크는 index.html이 주소창에서 미리 지우고 window.__csLockedLink에 옮겨 둔다
  const hash = window.__csLockedLink || window.location.hash
  window.__csLockedLink = undefined
  currentRoute.value = parseRoute(hash)
  const sendHash = window.__csSendLink || hash
  window.__csSendLink = undefined
  const sendText = parseSendLink(sendHash)
  // 그룹 방 초대 링크(#/pv?...)도 index.html이 주소창에서 미리 지우고 window.__csGroupInvite에 옮겨 둔다. 열어도 자동 입장하지 않는다
  const inviteHash = window.__csGroupInvite || (hash.startsWith('#/pv?') ? hash : undefined)
  window.__csGroupInvite = undefined

  console.log('[App] 라우트 파싱 결과:', currentRoute.value)

  // 다운로드 페이지인 경우 소켓 연결하지 않고 바로 렌더링
  if (currentRoute.value.type === 'download') {
    console.log('[App] 다운로드 페이지 렌더링')
    return
  }

  // 잠긴 파일 링크도 룸에 접속하지 않고 그 파일 하나만 받는다
  if (currentRoute.value.type === 'locked' || currentRoute.value.type === 'locked-invalid') return

  // share-target 파라미터 감지
  const isShareTarget = new URLSearchParams(window.location.search).has('share-target')

  // 프리렌더 중에는 소켓에 연결하지 않아 정적 HTML에 접속 상태·토스트·룸 파일 목록이 구워지지 않게 한다
  if (window.__PRERENDER__) return

  applyGlobalQrArrival()

  window.addEventListener('cs-send-link', onSendLinkEvent)
  window.addEventListener('cs-group-invite', onGroupInviteEvent)
  window.addEventListener('cs-qr-code', onQrCodeEvent)
  if (window.__csQrCode) takeQrCode()
  else if (window.__csQrNoHash) qrArrival.markNoHash()
  window.__csQrNoHash = undefined
  qrHost.start()
  // 확인 시트를 먼저 띄운다 (소켓 등록은 "들어가기"를 누른 뒤 기다린다)
  if (inviteHash) groupRooms.acceptInvite(parseInvite(inviteHash))

  // 보관 남은 시간 갱신 + 만료된 잠긴 텍스트 정리
  // 탭이 숨겨져 있거나 만료 시각이 있는 글이 없으면 건너뛴다
  nowTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return
    if (!textShare.sharedTexts.value.some((x) => typeof x.expiresAt === 'number')) return
    nowTick.value = Date.now()
    textQueue.expire(nowTick.value)
  }, 15000)
  document.addEventListener('visibilitychange', onNowVisibility)

  // 도착 알림: 지원 여부 확인 + 구독 맞춤, 알림 클릭으로 열렸는지 확인
  navigator.serviceWorker?.addEventListener('message', onServiceWorkerMessage)
  push.init().then(() => push.sync()).catch(() => {})

  // 공유 룸에 연결
  await connectToRoom()
  askPushTarget().then(handlePushTarget).catch(() => {})

  // Web Share Target으로 진입한 경우 공유 데이터 처리
  if (isShareTarget) {
    console.log('[App] Share target 감지, 공유 데이터 처리 중...')
    await handleShareTargetData()
  }

  // 텍스트 미리 채우기 링크: 입력란만 채운다. 전송은 사용자가 '공유'를 눌러야 한다
  if (sendText) await applySendLink(sendText)
  // 연결하는 동안 해시가 바뀌어 들어온 링크도 처리
  onSendLinkEvent()

  // URL을 깨끗하게 정리
  window.history.replaceState(null, '', window.location.pathname)

  document.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  clearInterval(nowTimer)
  offReconnected?.()
  offIpRoomChanged?.()
  document.removeEventListener('visibilitychange', onNowVisibility)
  navigator.serviceWorker?.removeEventListener('message', onServiceWorkerMessage)
  if (cleanupUserLeft) cleanupUserLeft()
  if (cleanupOnMessage) cleanupOnMessage()
  document.removeEventListener('paste', handlePaste)
  window.removeEventListener('cs-send-link', onSendLinkEvent)
  window.removeEventListener('cs-group-invite', onGroupInviteEvent)
  window.removeEventListener('cs-qr-code', onQrCodeEvent)
  qrArrival.destroy()
  pairFlow.destroy()
  socket.destroy()
})
</script>

<template>
  <div id="app">
    <ConfirmSheet :open="!!confirmSheet" :title="confirmSheet?.title || ''" :body="confirmSheet?.body || ''" :ok-label="confirmSheet?.ok || ''" :cancel-label="confirmSheet?.cancel || ''" @ok="answerConfirm(true)" @cancel="answerConfirm(false)" />
    <div class="app-frame" :class="{ 'app-frame--narrow': currentRoute.type === 'download' }">
      <!-- 잠긴 파일 QR·링크 받기 -->
      <LockedLinkPage
        v-if="currentRoute.type === 'locked' || currentRoute.type === 'locked-invalid'"
        :link="currentRoute.type === 'locked' ? currentRoute : null"
      />

      <!-- 다운로드 페이지 -->
      <DownloadPage
        v-else-if="currentRoute.type === 'download'"
        :room-id="currentRoute.roomId"
        :file-names-base64="currentRoute.fileNamesBase64"
      />

      <!-- 일반 룸 화면 -->
      <RoomScreen
        v-else
        :is-connecting="isConnecting"
        :room-id="activeRoomId"
        :files="visibleFiles"
        :texts="visibleTexts"
        :text-receiver-count="textReceiverCount"
        :text-storage-mode="textStorageMode"
        :is-loading="fileManager.isLoading.value || isConnecting || initialTextsLoading"
        :user-count="socket.usersInRoom.value"
        :scope="shareScope.scope.value"
        :ip-room-devices="socket.ipRoomDevices.value"
        :global-room-devices="socket.globalRoomDevices.value"
        :qr-url="qrHost.qrUrl.value"
        :qr-pinned-device="qrArrival.pinned.value"
        :my-identity="socket.myIdentity.value"
        :my-socket-id="socket.mySocketId.value"
        :reroll-available-at="socket.rerollAvailableAt.value"
        :pair-enabled="pairFlow.enabled"
        :private-rooms="privateRooms.rooms"
        :private-devices="socket.privateRoomDevices?.value ?? {}"
        :pair-states="pairFlow.pairStates.value"
        :highlight-room-id="pairFlow.highlightRoomId.value"
        @pair-invite="pairFlow.invite"
        @pair-cancel="pairFlow.cancel"
        :pair-incoming="pairFlow.incoming.value"
        :nav-unread="navUnread.counts"
        :nav-active-room-id="activeRoomId"
        :nav-pending="!!pairFlow.incoming.value || !!groupRooms.joinSheet.value"
        @nav-seen="navUnread.clear"
        @pair-confirm="pairFlow.confirmInvite"
        @leave-private="handlePrivateLeave"
        @leave-rooms="handleLeaveRooms"
        @rename-room="handleRenameRoom"
        @scan-result="handleScanResult"
        @group-create="groupRooms.createRoom"
        @group-add="groupRooms.openChoice"
        @code-enter="groupRooms.openEnter"
        @group-invite="groupRooms.openInvite"
        @reroll-identity="handleRerollIdentity"
        @hint-copied="notification.showSuccess(t('file.copied'))"
        :has-more="fileManager.hasMoreForRoom(activeRoomId)"
        @copy-image="handleCopyImage"
        @upload-files="handleUploadFiles"
        @select-scope="onSelectScope"
        @download-file="handleDownloadFile"
        @edit-file="handleEditFile"
        @download-parallel="handleDownloadParallel"
        @copy-selected-to-clipboard="handleCopySelectedToClipboard"
        @delete-file="handleDeleteFile"
        @delete-selected="handleDeleteSelected"
        @clear-storage="handleClearStorage"
        @remove-text="handleRemoveText"
        @cancel-text="handleCancelQueuedText"
        @unlock-text="handleUnlockText"
        @send-text-as-file="handleSendTextAsFile"
        @clear-all-texts="handleClearAllTexts"
        @copy-text="handleCopyText"
        @paste-content="handlePasteContent"
        :prefill-text="prefillText"
        @share-text="handleShareText"
        :uploads="notification.uploads.value"
        @cancel-upload="cancelUpload"
        @cancel-all="cancelAllUploads"
        @load-more="handleLoadMore"
      />

      <!-- 창 전체 드롭 -->
      <WindowDropOverlay
        :disabled="isMobile"
        :enabled="roomManager.roomIds.value.length > 0"
        :blocked="isShareConfirmOpen || publicGuard.isOpen.value || !!pairFlow.confirming.value || !!incomingSession || !!groupRooms.inviteSheet.value || !!groupRooms.joinSheet.value || !!groupRooms.legacySheet.value || groupRooms.choiceSheet.value || groupRooms.enterSheet.value"
        :scope-kind="isGroupRoomId(privateRoomIdOfScope(shareScope.scope.value)) ? 'group' : isPrivateScope(shareScope.scope.value) ? 'private' : shareScope.scope.value"
        @drop-files="handleUploadFiles"
      />

      <!-- 알림 토스트 -->
      <NotificationToast :message="notification.notification.value" :undo="undoToast" @undo="undoPendingDelete" />

      <PublicShareConfirm
        :is-open="publicGuard.isOpen.value"
        @confirm="publicGuard.accept()"
        @cancel="publicGuard.cancel()"
      />

      <!-- 1:1 연결: 받은 요청 / 그림 확인 -->
      <PairRequestSheet
        :session="incomingSession"
        :announcement="pairFlow.announcement.value"
        @respond="({ accept, block, same, mismatch }) => pairFlow.respond(accept, { block, same, mismatch })"
        @cancel="pairFlow.cancel(incomingSession?.sessionId)"
      />
      <PairConfirmSheet
        :session="pairFlow.confirming.value"
        :me="{ identity: socket.myIdentity.value }"
        @confirm="pairFlow.confirm"
        @cancel="pairFlow.cancelConfirming"
      />

      <!-- 그룹 방: 초대 QR / 입장 확인 (링크를 열어도 이 시트에서 "들어가기"를 눌러야 들어간다) -->
      <GroupInviteSheet
        :sheet="groupRooms.inviteSheet.value"
        :tab="groupRooms.inviteTab.value"
        :code-state="groupRooms.codeState.value"
        @close="groupRooms.closeInvite"
        @copy="groupRooms.copyInviteLink"
        @copy-command="groupRooms.copyTerminalCommand"
        @tab="groupRooms.selectInviteTab"
        @code-renew="groupRooms.renewCode"
        @code-decide="groupRooms.decideCode"
      />
      <RoomAddSheet :open="groupRooms.choiceSheet.value" @close="groupRooms.closeChoice" @create="groupRooms.createFromChoice" @enter="groupRooms.openEnter" />
      <PictureCodeEnterSheet
        :open="groupRooms.enterSheet.value"
        :status="groupRooms.enterState.value.status"
        :warn="groupRooms.enterState.value.warn"
        :retry-after-sec="groupRooms.enterState.value.retryAfterSec"
        @close="groupRooms.closeEnter"
        @submit="groupRooms.submitCode"
        @cancel="groupRooms.cancelEnter"
      />
      <MultiDownloadSheet :sheet="multiDownload.sheet.value" @close="multiDownload.close" @run="multiDownload.run" />
      <LegacyInviteSheet
        :sheet="groupRooms.legacySheet.value"
        :status="legacyStatus"
        :peer-name="legacyPeerName"
        :mine-qr-url="qrHost.roomQrUrl.value || ''"
        @mine-shown="groupRooms.trackRoomQrOpen('private')"
        @arrived="groupRooms.legacyArrived(legacyPeerName)"
        @close="groupRooms.closeLegacy" @create="groupRooms.createFromLegacy" />
      <GroupJoinSheet :sheet="groupRooms.joinSheet.value" @confirm="groupRooms.confirmJoin" @cancel="groupRooms.cancelJoin" />

      <FileEditSheet v-if="editSheet" :file="editSheet.file" :tool="editSheet.tool" :scope="editSheet.scope" :hooks="editSheet.hooks" :name-hint="editSheet.nameHint" :edit-meta="editSheet.meta" @close="editSheet = null" />

      <!-- 모바일 Share Sheet 공유 확인 시트 -->
      <ShareConfirmSheet
        :is-open="isShareConfirmOpen"
        :file-count="shareConfirmSummary.fileCount"
        :has-text="shareConfirmSummary.hasText"
        :private-rooms="privateRooms.rooms"
        :initial-scope="shareScope.scope.value"
        @confirm="handleShareConfirm"
        @cancel="handleShareCancel"
      />
    </div>
  </div>
</template>

<style scoped>
#app {
  display: flex;
  justify-content: center;
  width: 100%;
  min-height: 100vh;
}

/* 데스크톱에서도 모바일 폭(480px)의 "폰 프레임"으로 렌더링한다.
   position:fixed 요소(하단 액션바 등)는 실제 뷰포트에 고정된 채로 두고,
   각 요소 쪽에서 프레임 폭에 맞춰 스스로 중앙 정렬한다 (contain으로 containing
   block을 바꾸면 fixed 요소가 스크롤에 따라 같이 움직여버리기 때문에 사용하지 않음). */
.app-frame {
  position: relative;
  width: 100%;
  /* 작업 영역 폭(760/1040px)은 RoomScreen이 정한다. 다운로드 페이지만 좁게 유지 */
  max-width: 100%;
  min-height: 100dvh;
  background-color: var(--color-surface);
  box-shadow: none;
}

.app-frame--narrow {
  max-width: 30rem;
}
</style>
