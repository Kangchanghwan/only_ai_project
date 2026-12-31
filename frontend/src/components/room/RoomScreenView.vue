<script setup>
import { lazyComponent } from '../../utils/lazyComponent'
import { computed, ref, provide, toRefs, watch, onMounted, onBeforeUnmount } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import AppHeader from '../../layouts/AppHeader.vue'
import AppFooter from '../../layouts/AppFooter.vue'
import ShareScopeTabs from './ShareScopeTabs.vue'
import FileGallery from '../items/FileGallery.vue'
import TextShareBox from '../items/TextShareBox.vue'
import RoomAvatars from './RoomAvatars.vue'
import DevicesSheet from '../mobile/DevicesSheet.vue'
import { onRoomConnected } from '../../utils/activationMetrics'
import { useEmptyStateMetrics } from '../../composables/room/useEmptyStateMetrics'
import TransferProgress from '../items/TransferProgress.vue'
import { SENDER_CONTEXT_KEY } from '../../utils/senderContext'
import LandingContent from '../../layouts/LandingContent.vue'
import { roomDisplayName } from '../../utils/roomDisplayName'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
const MyRoomsModal = lazyComponent(() => import('../sheets/MyRoomsModal.vue'))
import { useShownOnce } from '../../composables/ui/useShownOnce'
import InvitePanel from './InvitePanel.vue'
import QrWaitNotice from './QrWaitNotice.vue'
import { linkStateKey } from '../../utils/linkState'
import EditStartCard from './EditStartCard.vue'
import InviteCard from '../mobile/InviteCard.vue'
import { allMine } from '../../utils/waitingItems'
import { EMPTY_STATE_QR_URL } from '../../utils/emptyState'
const PhoneConnectSheet = lazyComponent(() => import('../sheets/PhoneConnectSheet.vue'))
import RoomRenameSheet from '../sheets/RoomRenameSheet.vue'
import { useRoomViewStore } from '../../stores/roomView'
import { useRoomSwitcher } from '../../composables/room/useRoomSwitcher'
import { isValidIdentity, identityName } from '../../utils/identity'
import { trackEvent } from '../../utils/analytics'
import { shareInvite } from '../../utils/shareInvite'
import { useNotification } from '../../composables/ui/useNotification'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import { isPrivateScope, privateRoomIdOfScope, scopeForPrivateRoom } from '../../composables/room/useShareScope'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { isMeDevice, countRoomDevices } from '../../utils/devices'
import { socketService } from '../../services/socketService'
import { sameIdentity } from '../../utils/identity'
import { readListHint, saveListHint, readDeviceHint } from '../../utils/layoutHint'
import { isGroupRoomId } from '../../utils/groupRoom'
import MobileShell from '../mobile/MobileShell.vue'

const { t, locale } = useI18n()

const roomView = useRoomViewStore().view
// 연결·기기·방·1:1 상태는 props 대신 저장소(stores/roomView.js)에서 읽는다 (RoomScreen 컨테이너가 채운다)
const { textReceiverCount, textStorageMode, userCount, isConnecting, linkState, hasMore, ipRoomDevices, globalRoomDevices, qrUrl, qrPinnedDevice, myIdentity, mySocketId, rerollAvailableAt, pairEnabled, privateRooms, privateDevices, pairStates, pairIncoming, highlightRoomId } = toRefs(roomView)

const props = defineProps({
  /** #/send?t= 링크로 받은 텍스트: 텍스트 탭을 열고 입력란을 채운다 */
  prefillText: { type: String, default: '' },
  roomId: {
    type: String,
    default: null
  },
  files: {
    type: Array,
    default: () => []
  },
  texts: {
    type: Array,
    default: () => []
  },
  /** 현재 범위에서 텍스트를 받을 수 있는 다른 기기 수 */
  /** 지금 범위로 보내는 텍스트의 보관 방식: private | locked | plain | none(보관 안 함) */
  isLoading: {
    type: Boolean,
    default: false
  },
  scope: {
    type: String,
    default: 'ip'
  },
  /** 빈 화면 QR에 담을 주소 (ConnectionCard로 전달) */
  /** QR로 찾은 다른 네트워크의 PC (ConnectionCard로 전달) */
  /** 내 정체성/소켓 ID (구버전 백엔드면 null → 기존 아이콘 표시로 폴백) */
  /** 1:1 연결: 비공개 방 목록 [{roomId, peer, status}] / 방별 접속 기기 / 기기 행 상태 / 방금 연결된 방 */
  privateDevices: { type: Object, default: () => ({}) },
  pairStates: { type: Object, default: () => ({}) },
  /** 받은 1:1 요청 세션(state === 'incoming') 또는 null: 보낸 기기 카드에서 수락/거절 */
  /** 하단 내비 배지: { [roomId]: 새 항목 수 }, 지금 보는 방, 대기 중인 참여·연결 요청 */
  /** 진행 중인 업로드/다운로드 (App.vue 상태) */
  uploads: {
    type: Map,
    default: () => new Map()
  }
})

const emit = defineEmits([
  'copy-image',
  'upload-files',
  'download-file',
  'edit-file',
  'edit-local',
  'convert-pdf',
  'download-parallel',
  'copy-selected-to-clipboard',
  'delete-file',
  'delete-selected',
  'clear-storage',
  'remove-text',
  'cancel-text',
  'unlock-text',
  'send-text-as-file',
  'clear-all-texts',
  'copy-text',
  'paste-content',
  'load-more',
  'select-scope',
  'reroll-identity',
  'scan-result',
  'share-text',
  'cancel-upload',
  'cancel-all',
  'pair-invite',
  'pair-cancel',
  'pair-confirm',
  'leave-private',
  'group-create',
  'group-add',
  'code-enter',
  'group-invite',
  'rename-room',
  'leave-rooms'
])



// 1:1 탭이면 그 방의 접속 기기(나 + 상대)를 보여 준다
const currentRoom = computed(() => {
  const id = privateRoomIdOfScope(props.scope)
  return id ? privateRooms.value.find((r) => r.roomId === id) || null : null
})
const activeDevices = computed(() => {
  if (isPrivateScope(props.scope)) {
    const room = currentRoom.value
    return privateDevices.value[room?.roomId] ?? (room?.peer ? [room.peer] : [])
  }
  return props.scope === 'global' ? globalRoomDevices.value : ipRoomDevices.value
})

// 방 바꾸기(PC 방 목록 시트 + 모바일 방 전환)가 함께 쓰는 데이터·동작
const { peerLabel, roomMembersApi, roomMembers, roomRows, roomListOpen, renameTarget, pickRoom, openRename, saveRename, leaveRooms, createFromList } = useRoomSwitcher({
  get privateRooms() { return privateRooms.value },
  get privateDevices() { return privateDevices.value },
  get mySocketId() { return mySocketId.value },
  get myIdentity() { return myIdentity.value },
  get scope() { return props.scope }
}, emit)

// 그룹 방은 "상대" 한 명이 없다: 나갔어요/오프라인/다시 연결 안내를 쓰지 않는다
const isGroupRoom = computed(() => isGroupRoomId(currentRoom.value?.roomId))
const groupMemberCount = computed(() => {
  const id = currentRoom.value?.roomId
  const devs = id ? privateDevices.value[id] : null
  return Array.isArray(devs) ? countRoomDevices(devs, mySocketId.value, myIdentity.value) : null
})
const groupOthers = computed(() => {
  const id = currentRoom.value?.roomId
  const devs = id ? privateDevices.value[id] : null
  return Array.isArray(devs) ? devs.filter((d) => !isMeDevice(d, mySocketId.value, myIdentity.value)) : []
})
// 같은 네트워크 탭: 다른 기기가 있어 빈 화면 QR이 숨은 동안에도 접힌 QR 줄을 둔다
// 같은 네트워크 탭 "휴대폰 초대" 시트 (측정은 접속당 한 번: 방 초대 창과 같은 세션 플래그)
const phoneSheetOpen = ref(false)
let phoneOpenSent = false
// 비공개 방으로 이동하면(QR로 방이 열림) 휴대폰 초대 시트는 닫는다
watch(() => props.scope, (sc) => { if (isPrivateScope(sc)) phoneSheetOpen.value = false })
const phoneSheetMode = ref('ip')
function openPhoneSheet() {
  phoneSheetMode.value = props.scope === 'global' ? 'global' : 'ip'
  phoneSheetOpen.value = true
  if (phoneOpenSent) return
  let flagged = false
  try { flagged = sessionStorage.getItem('cs_room_qr_open_sent') === '1' } catch { /* 무시 */ }
  if (flagged) return
  phoneOpenSent = true
  try { sessionStorage.setItem('cs_room_qr_open_sent', '1') } catch { /* 무시 */ }
  try { trackEvent('room_qr_open', { room_kind: 'ip', source: 'card' }) } catch { /* 측정 실패 무시 */ }
}
// 비공개 방(1:1·그룹)에 다른 기기가 실제 접속 중이면 connected_any (측정 전용, 화면 변화 없음)
watch([() => groupOthers.value.length, () => props.scope], ([n, sc]) => {
  if (n >= 1 && isPrivateScope(sc)) onRoomConnected()
}, { immediate: true })
// 상대가 나갔을 때 "다시 연결": 같은 상대가 ip/전체 공유 목록에 보이면 다시 초대할 수 있다
// PC 빈 방: 나뿐이고 목록이 비면 목록 자리에 초대 패널 (항목이 생기거나 다른 기기가 들어오면 사라진다)
const isWide = useMediaQuery('(min-width: 640px)')
// 처음 목록을 받는 동안만 "불러오는 중"이다. 화면 복귀·재연결 때의 재조회는 빈 방 입력 카드와 file input을 다시 그리지 않는다
// (안드로이드 파일 선택창에서 돌아올 때 input이 사라져 change가 오지 않던 문제)
const listLoadedOnce = ref(!props.isLoading)
watch(() => props.isLoading, (v) => { if (!v) listLoadedOnce.value = true })
const listLoading = computed(() => props.isLoading && !listLoadedOnce.value)
const showInvitePanel = computed(() => {
  const r = currentRoom.value
  if (!r || !isWide.value || listLoading.value || props.files.length > 0 || props.texts.length > 0) return false
  if (isGroupRoom.value) return groupOthers.value.length === 0
  return r.status === 'offline' || r.status === 'connecting'
})
// 같은 네트워크 빈 화면(PC): 나 말고 같은 네트워크 기기가 없고 목록이 비면 입력 상자 위에 초대 패널 (QR 은 시트와 같은 qrUrl)
const ipOthers = computed(() => ipRoomDevices.value.filter((d) => !isMeDevice(d, mySocketId.value, myIdentity.value)))
const showIpPanel = computed(() => props.scope === 'ip' && isWide.value && !listLoading.value && props.files.length === 0 && props.texts.length === 0 && ipOthers.value.length === 0)
// 혼자서 먼저 보낸 뒤: 목록에 내가 보낸 것만 있고 아직 받을 기기가 없으면 여는 방법(QR·링크)을 계속 보인다
const waitingAlone = computed(() => {
  if (props.scope !== 'ip' || listLoading.value || ipRoomDevices.value.length === 0 || ipOthers.value.length > 0) return false
  return allMine([...props.files, ...props.texts], myIdentity.value)
})
const peerLeft = computed(() => !isGroupRoom.value && currentRoom.value?.status === 'left')
// 상대 오프라인: 파일은 올릴 수 있고(상대가 나중에 받음), 텍스트도 10분 보관되므로 보낼 수 있다
// (보관을 지원하지 않는 구버전 서버면 접속 중인 상대에게만 가므로 막는다)
const peerOffline = computed(() => !isGroupRoom.value && currentRoom.value?.status === 'offline')
const peerConnecting = computed(() => currentRoom.value?.status === 'connecting')

// 다른 네트워크 기기: 전체 공유 방에는 있고 내 IP 방에는 없는 기기 (socketId 기준)
const otherNetworkDevices = computed(() => {
  const inIp = new Set(ipRoomDevices.value.map((d) => d.socketId))
  return globalRoomDevices.value.filter((d) => !inIp.has(d.socketId) && !isMeDevice(d, mySocketId.value, myIdentity.value))
})

/** 전체 공유 방이 기준 인원을 넘었을 때, 같은 네트워크 탭에서 목록에 안 보이는 다른 네트워크 기기 수 */
const rosterRef = ref(null)
const otherNetworkMore = computed(() => {
  if (props.scope !== 'ip' || !socketService.globalRoomTruncated.value) return 0
  return Math.max(0, socketService.globalRoomTotal.value - ipRoomDevices.value.length - otherNetworkDevices.value.length)
})
// 같은 네트워크 "+ 초대" 창의 다른 네트워크 목록 (같은 네트워크 탭에서만)
const phoneOtherNetwork = computed(() => (props.scope === 'ip' ? otherNetworkDevices.value : []))
// 기기 목록 창: 같은 네트워크 탭 = 연결 요청, 그룹 방 = 이 방에 초대(이미 방에 있는 기기는 뺀다). 1:1 방·전체 공유에는 없다
const sheetOtherNetwork = computed(() => {
  if (props.scope === 'ip') return otherNetworkDevices.value
  if (isGroupRoom.value) {
    const inRoom = new Set((privateDevices.value[currentRoom.value?.roomId] || []).map((d) => d.socketId))
    return otherNetworkDevices.value.filter((d) => !inRoom.has(d.socketId))
  }
  return []
})
const sheetOtherMore = computed(() => (props.scope === 'ip' ? otherNetworkMore.value : 0))
const reinviteDevice = computed(() => {
  const peer = isGroupRoom.value ? null : currentRoom.value?.peer
  if (!peer || !peerLeft.value) return null
  return [...ipRoomDevices.value, ...globalRoomDevices.value].find((d) =>
    !isMeDevice(d, mySocketId.value, myIdentity.value) &&
    (d.socketId === peer.socketId || sameIdentity(d.identity, peer.identity))
  ) || null
})
const reinviteState = computed(() => (reinviteDevice.value ? pairStates.value[reinviteDevice.value.socketId] || null : null))

// 1:1 연결 동작을 기기 목록(DeviceList)에 내려준다. pairEnabled가 아니면 제공하지 않아 버튼이 나타나지 않는다
if (pairEnabled.value) {
  provide(PAIR_CONTEXT_KEY, {
    states: computed(() => pairStates.value),
    invite: (device) => emit('pair-invite', device),
    cancel: (sessionId) => emit('pair-cancel', sessionId),
    confirm: (sessionId) => emit('pair-confirm', sessionId),
    incoming: computed(() => pairIncoming.value),
    open: (roomId) => emit('select-scope', scopeForPrivateRoom(roomId))
  })
}

// 파일 카드/텍스트 항목의 보낸 사람 표시(나/타인/나간 기기)에 쓰이는 문맥
provide(SENDER_CONTEXT_KEY, {
  mySocketId: mySocketId,
  myIdentity: myIdentity,
  devices: activeDevices
})

// 공개 범위(ip/전체)에서 목록이 "비어 있음"으로 확정되면 안내·소개·푸터를 메인 화면 목록 아래에 보인다
const extraTarget = ref(null)
const isPrerender = typeof window !== 'undefined' && !!window.__PRERENDER__
// 소개·푸터는 사용법 창 안에만 둔다(홈 화면에는 보이지 않음). DOM은 유지
const showExtraInMain = computed(() => false)
const { bg: accentBg } = useScopeAccent(() => props.scope)

// ── 지난번 목록 배치 기억: 로딩 중 입력 칸 높이와 자리 표시 줄 수를 지난번과 같게 잡아 목록이 움직이지 않게 한다 ──
const listHint = computed(() => (props.isLoading && !isPrerender ? readListHint(props.scope) : null))
/** 연결되기 전 기기 수 자리에 쓰는 말 ('' 이면 기기 수를 그대로 보인다) */
const linkText = computed(() => (linkState.value ? t(linkStateKey(linkState.value)) : ''))
/** 입력 칸 안내: 쓰던 중 연결이 끊겼으면 그 말을, 상대가 오프라인이라 막혔으면 그 이유를 */
const composeNote = computed(() => {
  if (linkState.value === 'lost' && !peerLeft.value) return t('pair.linkLostNote')
  return peerOffline.value && textStorageMode.value === 'none' ? t('pair.offlineTextNote') : ''
})
/** QR을 찍고 다른 네트워크 PC에 보낸 연결 요청: PC 쪽 수락을 기다리는 동안 이 화면에 알린다 */
const qrWaiting = computed(() => (qrPinnedDevice.value ? { sessionId: pairStates.value[qrPinnedDevice.value.socketId]?.sessionId || '' } : null))
/** 서버 연결 전(기기 목록이 아직 없음)에 지난번 받을 기기 수: 연결 전에 '받을 기기 0대'를 잠깐 그렸다 지우는 일을 막는 데만 쓴다 */
const receiverHint = computed(() => {
  if (isPrerender || activeDevices.value.length > 0) return null
  const others = (readDeviceHint(props.scope)?.cards || 0) - 1
  return others > 0 ? others : null
})
// 지난번에 이 범위에 항목이 있었으면, 첫 목록이 오기 전(연결 전·로딩 중)에도 '항목 있는 배치'(자리표시 줄 + 하단 입력줄)로 그린다.
// 빈 방 안내·초대 카드를 잠깐 그렸다 지우며 배치 전체가 바뀌던 CLS를 막는다. 실제 결과가 기억과 다를 때만 바뀐다. 모바일 배치(show-empty·empty-pending)에만 쓴다
let sawLoading = props.isLoading
const firstListDone = ref(false)
watch(() => props.isLoading, (v) => { if (v) sawLoading = true; else if (sawLoading) firstListDone.value = true })
const hintHasItems = computed(() => {
  if (isPrerender || firstListDone.value || props.files.length > 0 || props.texts.length > 0) return false
  const h = readListHint(props.scope)
  return !!h && ((Number(h.rows) || 0) > 0 || !!h.hasTexts)
})
/** 모바일: 처음 목록을 받는 중이고 지난번 기억이 없으면 빈 방과 같은 자리를 미리 잡는다(파일이 있는 방이면 로딩 뒤 목록으로 바뀐다) */
const mobileEmptyPending = computed(() => listLoading.value && props.files.length === 0 && props.texts.length === 0 && !peerLeft.value && !(listHint.value?.rows > 0) && !listHint.value?.hasTexts && !hintHasItems.value)
/** 입력 칸을 낮게 그릴지: 항목이 있거나, 로딩 중인데 지난번에 항목이 있었을 때 */
const composerHasItems = computed(() => props.files.length > 0 || props.texts.length > 0 || (listHint.value?.rows || 0) > 0)
// 로딩이 끝난 뒤의 목록 상태만 기억한다 (연결 전의 빈 목록은 저장하지 않도록 즉시 실행하지 않는다)
watch(
  [() => props.isLoading, () => props.files.length, () => props.texts.length, () => props.scope],
  ([loading, nFiles, nTexts, scope]) => {
    if (loading || isPrerender) return
    saveListHint(scope, { files: nFiles, texts: nTexts })
  }
)

// ── 모바일 셸(<640px): 같은 상태·이벤트를 쓰는 앱형 화면. 640px 이상은 아래 기존 화면 그대로 ──
const NARROW_QUERY = '(max-width: 639.98px)'
const headerRef = ref(null)
const devicesOpen = ref(false)
const roomMenuOpen = ref(false)
const roomMenuPos = ref({})
function toggleRoomMenu(e) {
  if (!roomMenuOpen.value) {
    const r = e.currentTarget.getBoundingClientRect()
    roomMenuPos.value = { top: `${r.bottom}px`, right: `${Math.max(8, window.innerWidth - r.right)}px` }
  }
  roomMenuOpen.value = !roomMenuOpen.value
}
const narrow = useMediaQuery(NARROW_QUERY)
// 빈 화면 측정: PC는 같은 네트워크 초대 패널(showIpPanel), 휴대폰은 공유 탭의 초대 카드(MobileShell이 알려 줌)
// 내가 명단에 들어온 뒤(혼자인 게 확실할 때)만 센다. 예전 기기 카드(ConnectionCard)와 같은 기준
const mobileInviteCardShown = ref(false)
const ipAlone = computed(() => props.scope === 'ip' && ipRoomDevices.value.length > 0 && ipOthers.value.length === 0)
useEmptyStateMetrics({
  shown: () => ipAlone.value && (narrow.value ? mobileInviteCardShown.value : showIpPanel.value),
  alone: () => ipAlone.value,
  ipOthers: () => ipOthers.value.length,
  isIp: () => props.scope === 'ip',
  locale: () => locale.value
})
const mobileScopeKind = computed(() => (isPrivateScope(props.scope) ? 'private' : props.scope === 'global' ? 'global' : 'ip'))
const mobileRoomLabel = computed(() => {
  if (currentRoom.value) return roomDisplayName(privateRooms.value, currentRoom.value.roomId, t('group.unnamed'), peerLabel) || t('group.unnamed')
  return props.scope === 'global' ? t('shareScope.global') : t('shareScope.ip')
})
// PC 탭 앞 아바타: 나를 맨 앞에, 그 뒤에 그 범위의 다른 기기
const scopeAvatars = (list) => {
  const others = (list || []).filter((d) => !isMeDevice(d, mySocketId.value, myIdentity.value) && isValidIdentity(d?.identity)).map((d) => ({ identity: d.identity }))
  return isValidIdentity(myIdentity.value) ? [{ identity: myIdentity.value }, ...others] : others
}
// 방 목록의 같은 네트워크·전체 공유 기기 수: 기기 목록 시트와 같은 계산(같은 기기의 여러 탭은 1대)
const ipDeviceCount = computed(() => countRoomDevices(ipRoomDevices.value, mySocketId.value, myIdentity.value))
const globalDeviceCount = computed(() => (socketService.globalRoomTruncated.value
  ? socketService.globalRoomTotal.value
  : countRoomDevices(globalRoomDevices.value, mySocketId.value, myIdentity.value)))
const mobileOthers = computed(() => activeDevices.value.filter((d) => !isMeDevice(d, mySocketId.value, myIdentity.value)))
// 내 기기 카드: 명단에 내 기기가 있으면 그것, 아직 없으면(연결 전 등) 내 정체성으로 만든다
const mobileMeDevice = computed(() => {
  const mine = activeDevices.value.find((d) => isMeDevice(d, mySocketId.value, myIdentity.value))
  if (mine) return mine
  return isValidIdentity(myIdentity.value) ? { socketId: mySocketId.value || 'me', identity: myIdentity.value } : null
})
function mobileSelect(sel) {
  if (sel.kind === 'private') emit('select-scope', scopeForPrivateRoom(sel.roomId))
  else emit('select-scope', sel.kind)
}
const mobileInviteMode = computed(() => {
  if (props.scope === 'ip') return 'ip'
  if (isGroupRoom.value) return 'group'
  return 'none'
})
const inviteNotification = useNotification()
function mobileInviteShare() {
  return shareInvite({ url: qrUrl.value || EMPTY_STATE_QR_URL, text: t('invite.shareText'), scope: 'ip', t, notify: inviteNotification })
}
function mobileInviteQr() {
  if (currentRoom.value && isGroupRoom.value) emit('group-invite', currentRoom.value.roomId)
  else openPhoneSheet()
}
// 시트는 처음 열 때 코드를 불러와 마운트한다(첫 화면 번들 제외)
const phoneSheetShown = useShownOnce(() => phoneSheetOpen.value)
const roomListShown = useShownOnce(() => roomListOpen.value)
</script>

<template>
  <MobileShell
    v-if="narrow"
    :scope="scope"
    :scope-kind="mobileScopeKind"
    :room-label="mobileRoomLabel"
    :others="mobileOthers"
    :room-rows="roomRows"
    :ip-count="ipDeviceCount"
    :link-text="linkText"
    :global-count="globalDeviceCount"
    :me-device="mobileMeDevice"
    :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
    :compose-note="composeNote"
    :hide-composer="peerLeft"
    :item-count="files.length + texts.length"
    :show-empty="files.length === 0 && texts.length === 0 && !listLoading && !peerLeft && !hintHasItems"
    :empty-pending="mobileEmptyPending"
    :expect-others="receiverHint != null"
    :prefill-text="prefillText"
    :storage-mode="textStorageMode"
    @select="mobileSelect"
    :invite-mode="mobileInviteMode"
    :other-network="sheetOtherNetwork"
    :other-more="sheetOtherMore"
    :other-room-id="isGroupRoom ? currentRoom?.roomId : ''"
    @invite-qr="mobileInviteQr"
    @invite-share="mobileInviteShare"
    @invite-card="mobileInviteCardShown = $event"
    @scan-result="$emit('scan-result', $event)"
   
    @create="$emit('group-create')"
    @enter-code="$emit('code-enter')"
    @reroll="$emit('reroll-identity')"
    @share-text="$emit('share-text', $event)"
    @upload-files="$emit('upload-files', $event)"
    @paste-content="$emit('paste-content')"
  >
    <template #feed>
      <QrWaitNotice v-if="qrWaiting" class="mt-2 mb-3" :session-id="qrWaiting.sessionId" @cancel="$emit('pair-cancel', $event)" />
      <div v-if="scope === 'global'" class="mb-3 rounded-none border border-scope-global bg-scope-global/10 p-3 text-sm text-text-primary" role="note" dir="auto" data-testid="global-warning">{{ t('identity.globalWarning', { lock: t('lock.chipStart') }) }}</div>
      <PrivateRoomStrip
        v-if="currentRoom"
        :room="currentRoom"
        :display-name="mobileRoomLabel"
        :member-count="groupMemberCount"
        :others="groupOthers"
        :me="mobileMeDevice"
        :members="isGroupRoom ? roomMembers[currentRoom.roomId] || [] : null"
        @leave="$emit('leave-private', $event)"
        @rename="openRename"
        @invite="$emit('group-invite', $event)"
      />
      <p v-if="peerOffline" class="m-0 mb-2 text-xs text-text-secondary" role="status">{{ t('pair.offlineUploadNote') }}</p>
      <FileGallery
        :files="files" :room-id="roomId" :is-loading="isLoading && !mobileEmptyPending" :has-more="hasMore" :scope="scope" :uploads="uploads" :texts="texts" :loading-hint="listHint" mobile
        @remove-text="$emit('remove-text', $event)"
        @cancel-text="$emit('cancel-text', $event)"
        @unlock-text="$emit('unlock-text', $event)"
        @send-as-file="$emit('send-text-as-file', $event)"
        @clear-all-texts="$emit('clear-all-texts')"
        @copy-text="$emit('copy-text', $event)"
        @copy-image="$emit('copy-image', $event)"
        @download-file="$emit('download-file', $event)"
        @edit-file="(f, how) => $emit('edit-file', f, how)"
        @convert-pdf="(f) => $emit('convert-pdf', f)"
        @download-parallel="$emit('download-parallel', $event)"
        @copy-selected-to-clipboard="$emit('copy-selected-to-clipboard', $event)"
        @delete-file="$emit('delete-file', $event)"
        @delete-selected="(f, ids) => $emit('delete-selected', f, ids)"
        @clear-storage="$emit('clear-storage')"
        @load-more="$emit('load-more')"
        @cancel-upload="$emit('cancel-upload', $event)"
        @cancel-all="$emit('cancel-all')"
      >
        <template v-if="peerLeft" #send>
          <div class="rounded-none border border-dashed border-scope-private p-4 mb-2 text-center" data-testid="peer-left-notice">
            <p class="m-0 text-sm text-text-secondary">{{ t('pair.peerLeftNotice') }}</p>
            <p v-if="reinviteState?.state === 'pending'" class="m-0 mt-2 text-sm font-semibold text-scope-private" role="status">{{ t('pair.pending') }}</p>
            <button v-else-if="reinviteDevice" type="button" class="mt-3 min-h-[44px] px-5 rounded-none bg-scope-private text-on-accent text-sm font-semibold" data-testid="pair-reinvite" @click="$emit('pair-invite', reinviteDevice)">{{ t('pair.reconnect') }}</button>
          </div>
        </template>
      </FileGallery>
      <InviteCard v-if="waitingAlone" class="mt-3" waiting @share="mobileInviteShare" @qr="mobileInviteQr" />
      <!-- 목록이 비면 소개·FAQ를 메인 화면에 둔다(검색엔진용 DOM 유지). 아니면 설정 > 사용법 안에 있다 -->
      <RoomRenameSheet :open="!!renameTarget" :name="renameTarget?.name || ''" @close="renameTarget = null" @save="saveRename" />
      <PhoneConnectSheet v-if="phoneSheetShown" :open="phoneSheetOpen" :mode="phoneSheetMode" :qr-url="qrUrl" :other-network="phoneOtherNetwork" :other-more="otherNetworkMore" @close="phoneSheetOpen = false" />
    </template>
    <template #empty="{ openHelp }">
      <TextShareBox
        :scope="scope"
        :prefill="prefillText"
        :receiver-count="textReceiverCount"
        :receiver-hint="receiverHint"
        :link-state="linkState"
        :storage-mode="textStorageMode"
        :has-items="false"
        :placeholder="t('mobile.placeholder')"
        enter-to-send
        help-hint
        hide-key-hints
        @open-help="openHelp"
        :send-label="t('mobile.send')"
        :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
        :compose-note="composeNote"
        @share-text="$emit('share-text', $event)"
        @upload-files="$emit('upload-files', $event)"
        @paste-content="$emit('paste-content')"
      />
      <EditStartCard v-if="ipAlone && !listLoading" layout="below" @pick="$emit('edit-local', $event)" />
    </template>
    <template #help>
      <div class="help-extra" data-testid="help-extra">
        <div class="landing-separator border-t border-border pt-6" data-testid="landing-separator"><LandingContent mobile /></div>
        <div class="border-t border-border pt-6"><AppFooter /></div>
      </div>
    </template>
  </MobileShell>
  <div v-else class="text-text-primary pb-6">
    <AppHeader ref="headerRef">
      <!-- 소개·푸터: 도움말 창 안에 두고 화면에서는 숨김(DOM 유지, SEO). 목록이 비면 메인 화면 아래로 옮긴다 -->
      <Teleport :to="extraTarget" :disabled="!showExtraInMain || !extraTarget">
      <div class="help-extra" data-testid="help-extra">
        <div class="landing-separator border-t border-border pt-6" data-testid="landing-separator">
          <LandingContent />
        </div>
        <div class="border-t border-border pt-6">
          <AppFooter />
        </div>
      </div>
      </Teleport>
    </AppHeader>

    <div class="page-shell px-4 sm:px-6">
      <!-- 방 + 기기 줄: 어느 방인지, 누가 있는지 한 줄에 -->
      <div class="bleed-line-b room-row-sticky relative flex items-stretch mb-3 sm:sticky sm:top-0 sm:z-20 sm:bg-[var(--color-bar-bg)] sm:border sm:border-[var(--color-bar-line)] sm:px-2" data-testid="room-row">
        <ShareScopeTabs
          :scope="scope"
          :private-rooms="privateRooms"
          :highlight-room-id="highlightRoomId"
          :group-create="pairEnabled"
          :room-members="roomMembers"
          @select="$emit('select-scope', $event)"
          @group-create="$emit('group-add')"
          @rooms-open="roomListOpen = true"
        />
        <button
          type="button"
          class="shrink-0 min-h-[44px] pl-3 ml-3 flex items-center gap-1 rounded-none bg-transparent border-0 border-l border-[var(--color-bar-line)]"
          :aria-label="t('mobile.devicesList')"
          aria-describedby="room-devices-count"
          aria-haspopup="dialog"
          data-testid="room-bar-devices-button"
          @click="devicesOpen = true"
        >
          <span id="room-devices-count" class="sr-only">{{ linkText || t('mobile.devicesCountDesc', { n: mobileOthers.length + (mobileMeDevice ? 1 : 0) }) }}</span>
          <span v-if="linkText" class="text-xs text-text-secondary whitespace-nowrap" aria-hidden="true" data-testid="room-link-state">{{ linkText }}</span>
          <RoomAvatars v-else :members="[mobileMeDevice, ...mobileOthers].filter((d) => d && isValidIdentity(d.identity))" size="xs" overflow="ellipsis" highlight-first loose :max="5" />
        </button>
      </div>
      <DevicesSheet :open="devicesOpen" :devices="mobileOthers" :me="mobileMeDevice" :pairable="!isPrivateScope(scope)" :reroll-available-at="rerollAvailableAt" :other-network="sheetOtherNetwork" :other-more="sheetOtherMore" :other-mode="isGroupRoom ? 'group' : 'pair'" :other-room-id="isGroupRoom ? currentRoom?.roomId : ''" @reroll="$emit('reroll-identity')" @close="devicesOpen = false" @connect="devicesOpen = false; openPhoneSheet()" />
      <!-- 방 탭만 한 줄 안내. 같은 네트워크·전체 공유는 아래 안내 상자 -->

      <QrWaitNotice v-if="qrWaiting" class="mb-4" :session-id="qrWaiting.sessionId" @cancel="$emit('pair-cancel', $event)" />

      <!-- 같은 네트워크 안내 상자: 전체 공유 경고와 같은 구조, 오른쪽에 초대 -->
      <div
        v-if="scope === 'ip'"
        class="mb-4 flex items-center gap-3 rounded-none border border-[var(--color-bar-line)] bg-surface p-3 text-sm text-text-primary"
        role="note"
        dir="auto"
        data-testid="ip-notice-box"
      >
        <span class="flex-1 min-w-0">{{ t('mobile.descIp') }}</span>
        <button type="button" class="shrink-0 min-h-[44px] px-4 rounded-none bg-surface border border-primary text-primary text-sm font-semibold" data-testid="scope-open-phone" @click="openPhoneSheet">{{ t('group.inviteShort') }}</button>
      </div>

      <!-- 전체 공유 경고: 항상 상단에 분명하게 -->
      <div
        v-if="scope === 'global'"
        class="global-warning mb-4 flex items-center gap-3 rounded-none border border-scope-global bg-scope-global/10 p-3 text-sm text-text-primary"
        role="note"
        dir="auto"
        data-testid="global-warning"
      >
        <span class="flex-1 min-w-0">{{ t('identity.globalWarning', { lock: t('lock.chipStart') }) }}</span>
        <button type="button" class="shrink-0 min-h-[44px] px-4 rounded-none bg-surface border border-scope-global text-scope-global text-sm font-semibold" data-testid="scope-open-phone" @click="openPhoneSheet">{{ t('globalQr.open') }}</button>
      </div>

      <!-- 1:1 안내 띠: 전체 공유 경고와 같은 자리 -->
      <PrivateRoomStrip
        v-if="currentRoom"
        :room="currentRoom"
        :display-name="currentRoom ? roomDisplayName(privateRooms, currentRoom.roomId, t('group.unnamed')) : ''"
        :member-count="groupMemberCount"
        :others="groupOthers"
        :me="mobileMeDevice"
        :members="currentRoom && isGroupRoom ? roomMembers[currentRoom.roomId] || [] : null"
        @leave="$emit('leave-private', $event)"
        @rename="openRename"
        @invite="$emit('group-invite', $event)"
      />
      <MyRoomsModal
        v-if="roomListShown"
        :open="roomListOpen"
        :rooms="roomRows"
        @close="roomListOpen = false"
        @select="pickRoom"
        @enter-code="roomListOpen = false; $emit('code-enter')"
      />
      <RoomRenameSheet :open="!!renameTarget" :name="renameTarget?.name || ''" @close="renameTarget = null" @save="saveRename" />
      <PhoneConnectSheet v-if="phoneSheetShown" :open="phoneSheetOpen" :mode="phoneSheetMode" :qr-url="qrUrl" :other-network="phoneOtherNetwork" :other-more="otherNetworkMore" @close="phoneSheetOpen = false" />

      <div class="workspace">
        <main class="ws-main sm:bg-surface sm:rounded-none p-0 sm:p-6 sm:border sm:border-border min-w-0">
          <div class="flex flex-col gap-8">
            <section data-testid="workspace-stack">
              <p v-if="peerOffline" class="m-0 mb-2 text-xs text-text-secondary" role="status" data-testid="peer-offline-upload-note">{{ t('pair.offlineUploadNote') }}</p>
              <FileGallery
                :files="files"
                :room-id="roomId"
                :is-loading="isLoading"
                :has-more="hasMore"
                :scope="scope"
                :uploads="uploads"
                :texts="texts"
                :loading-hint="listHint"
                mobile
                @remove-text="$emit('remove-text', $event)"
                @cancel-text="$emit('cancel-text', $event)"
                @unlock-text="$emit('unlock-text', $event)"
                @send-as-file="$emit('send-text-as-file', $event)"
                @clear-all-texts="$emit('clear-all-texts')"
                @copy-text="$emit('copy-text', $event)"
                @copy-image="$emit('copy-image', $event)"
                @download-file="$emit('download-file', $event)"
                @edit-file="(f, how) => $emit('edit-file', f, how)"
                @convert-pdf="(f) => $emit('convert-pdf', f)"
                @download-parallel="$emit('download-parallel', $event)"
                @copy-selected-to-clipboard="$emit('copy-selected-to-clipboard', $event)"
                @delete-file="$emit('delete-file', $event)"
                @delete-selected="(f, ids) => $emit('delete-selected', f, ids)"
                @clear-storage="$emit('clear-storage')"
                @load-more="$emit('load-more')"
                @cancel-upload="$emit('cancel-upload', $event)"
                @cancel-all="$emit('cancel-all')"
              >
                <!-- 상대가 나간 1:1 방: 업로드 칸 대신 안내 -->
                <template v-if="peerLeft" #send>
                  <div class="rounded-none border border-dashed border-scope-private p-4 mb-2 text-center" data-testid="peer-left-notice">
                    <p class="m-0 text-sm text-text-secondary">{{ t('pair.peerLeftNotice') }}</p>
                    <p v-if="reinviteState?.state === 'pending'" class="m-0 mt-2 text-sm font-semibold text-scope-private" role="status">{{ t('pair.pending') }}</p>
                    <button
                      v-else-if="reinviteDevice"
                      type="button"
                      class="mt-3 min-h-[44px] px-5 rounded-none bg-scope-private text-on-accent text-sm font-semibold"
                      data-testid="pair-reinvite"
                      @click="$emit('pair-invite', reinviteDevice)"
                    >{{ t('pair.reconnect') }}</button>
                  </div>
                </template>
                <template v-if="!peerLeft" #composer>
                  <InvitePanel v-if="showInvitePanel" class="mt-4 mb-4" :room-id="currentRoom.roomId" :group="isGroupRoom" :legacy-url="roomView.roomQrUrl || ''" />
                  <TextShareBox
                    :scope="scope"
                    :prefill="prefillText"
                    :receiver-count="textReceiverCount"
                    :receiver-hint="receiverHint"
        :link-state="linkState"
                    :storage-mode="textStorageMode"
                    :has-items="composerHasItems"
                    enter-to-send
                    help-hint
                    :send-label="t('mobile.send')"
                    @open-help="headerRef?.openHelp()"
                    :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
                    :compose-note="composeNote"
                    @share-text="$emit('share-text', $event)"
                    @upload-files="$emit('upload-files', $event)"
                    @paste-content="$emit('paste-content')"
                  />
                  <div v-if="showIpPanel || waitingAlone" class="mt-4 mb-4 flex flex-col gap-3" data-testid="alone-row">
                    <InvitePanel accent="ip" layout="row" :room-id="'ip'" :title="waitingAlone ? t('inviteCard.waitingTitle') : ''" :legacy-url="qrUrl || EMPTY_STATE_QR_URL" :hint="t('room.emptyState.qrLine')" :note="t('roomQr.line2Ip')" />
                    <EditStartCard v-if="showIpPanel" layout="below" @pick="$emit('edit-local', $event)" />
                  </div>
                </template>
              </FileGallery>
            </section>

          </div>
        </main>
      </div>
      <div ref="extraTarget" :class="showExtraInMain ? 'mt-8' : ''" data-testid="empty-extra-target"></div>
    </div>
  </div>
</template>

<style scoped>
/* 한 열 레이아웃: 768px 이상 최대 880px, 그 아래는 760px */
.page-shell {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  box-sizing: border-box;
}
@media (min-width: 768px) {
  .page-shell { max-width: 880px; }
}
.help-extra { display: flex; flex-direction: column; gap: 1.5rem; }
.help-extra :deep(#landing-content),
.help-extra :deep([data-testid="landing-content"]) { margin: 0; gap: 1.5rem; }
.help-extra :deep([data-testid="landing-content"] > div) {
  background: transparent; border: 0; border-radius: 0; padding: 0;
}
.help-extra :deep([data-testid="landing-content"] > nav) { padding: 0; }
.help-extra :deep([data-testid="landing-content"] h2) { font-size: 1.125rem; font-weight: 600; }
.help-extra :deep([data-testid="landing-content"] p),
.help-extra :deep([data-testid="landing-content"] li) { font-size: 0.875rem; }
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}
</style>
