<script setup>
import { computed, ref, provide, toRef, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeader from './AppHeader.vue'
import AppFooter from './AppFooter.vue'
import ShareScopeTabs from './ShareScopeTabs.vue'
import FileGallery from './FileGallery.vue'
import TextShareBox from './TextShareBox.vue'
import RoomAvatars from './RoomAvatars.vue'
import DevicesSheet from './mobile/DevicesSheet.vue'
import { onRoomConnected } from '../utils/activationMetrics'
import TransferProgress from './TransferProgress.vue'
import { SENDER_CONTEXT_KEY } from '../utils/senderContext'
import LandingContent from './LandingContent.vue'
import { roomDisplayName } from '../utils/roomDisplayName'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
import PhoneConnectSheet from './PhoneConnectSheet.vue'
import RoomListSheet from './RoomListSheet.vue'
import RoomRenameSheet from './RoomRenameSheet.vue'
import { useRoomMembers } from '../composables/useRoomMembers'
import { isValidIdentity, identityName } from '../utils/identity'
import { trackEvent } from '../utils/analytics'
import { useScopeAccent } from '../composables/useScopeAccent'
import { isPrivateScope, privateRoomIdOfScope, scopeForPrivateRoom } from '../composables/useShareScope'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'
import { isMeDevice } from '../utils/devices'
import { socketService } from '../services/socketService'
import { sameIdentity } from '../utils/identity'
import { readListHint, saveListHint, readDeviceHint } from '../utils/layoutHint'
import { isGroupRoomId } from '../utils/groupRoom'
import MobileShell from './mobile/MobileShell.vue'

const { t } = useI18n()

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
  textReceiverCount: { type: Number, default: null },
  /** 지금 범위로 보내는 텍스트의 보관 방식: private | locked | plain | none(보관 안 함) */
  textStorageMode: { type: String, default: 'none' },
  isLoading: {
    type: Boolean,
    default: false
  },
  userCount: {
    type: Number,
    default: 1
  },
  isConnecting: {
    type: Boolean,
    default: false
  },
  hasMore: {
    type: Boolean,
    default: false
  },
  scope: {
    type: String,
    default: 'ip'
  },
  ipRoomDevices: {
    type: Array,
    default: () => []
  },
  globalRoomDevices: {
    type: Array,
    default: () => []
  },
  /** 빈 화면 QR에 담을 주소 (ConnectionCard로 전달) */
  qrUrl: { type: String, default: undefined },
  /** QR로 찾은 다른 네트워크의 PC (ConnectionCard로 전달) */
  qrPinnedDevice: { type: Object, default: null },
  /** 내 정체성/소켓 ID (구버전 백엔드면 null → 기존 아이콘 표시로 폴백) */
  myIdentity: {
    type: Object,
    default: null
  },
  mySocketId: {
    type: String,
    default: null
  },
  rerollAvailableAt: {
    type: Number,
    default: 0
  },
  /** 1:1 연결: 비공개 방 목록 [{roomId, peer, status}] / 방별 접속 기기 / 기기 행 상태 / 방금 연결된 방 */
  pairEnabled: { type: Boolean, default: false },
  privateRooms: { type: Array, default: () => [] },
  privateDevices: { type: Object, default: () => ({}) },
  pairStates: { type: Object, default: () => ({}) },
  /** 받은 1:1 요청 세션(state === 'incoming') 또는 null: 보낸 기기 카드에서 수락/거절 */
  pairIncoming: { type: Object, default: null },
  /** 하단 내비 배지: { [roomId]: 새 항목 수 }, 지금 보는 방, 대기 중인 참여·연결 요청 */
  navUnread: { type: Object, default: () => ({}) },
  navActiveRoomId: { type: String, default: '' },
  navPending: { type: Boolean, default: false },
  highlightRoomId: { type: String, default: null },
  /** 진행 중인 업로드/다운로드 (App.vue 상태) */
  uploads: {
    type: Map,
    default: () => new Map()
  }
})

const emit = defineEmits([
  'copy-image',
  'hint-copied',
  'upload-files',
  'download-file',
  'edit-file',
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
  'nav-seen',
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
  return id ? props.privateRooms.find((r) => r.roomId === id) || null : null
})
const activeDevices = computed(() => {
  if (isPrivateScope(props.scope)) {
    const room = currentRoom.value
    return props.privateDevices[room?.roomId] ?? (room?.peer ? [room.peer] : [])
  }
  return props.scope === 'global' ? props.globalRoomDevices : props.ipRoomDevices
})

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
const DAY_MS = 24 * 60 * 60 * 1000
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

// 그룹 방은 "상대" 한 명이 없다: 나갔어요/오프라인/다시 연결 안내를 쓰지 않는다
const isGroupRoom = computed(() => isGroupRoomId(currentRoom.value?.roomId))
const groupMemberCount = computed(() => {
  const id = currentRoom.value?.roomId
  const devs = id ? props.privateDevices[id] : null
  return Array.isArray(devs) ? devs.length : null
})
const groupOthers = computed(() => {
  const id = currentRoom.value?.roomId
  const devs = id ? props.privateDevices[id] : null
  return Array.isArray(devs) ? devs.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)) : []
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
const peerLeft = computed(() => !isGroupRoom.value && currentRoom.value?.status === 'left')
// 상대 오프라인: 파일은 올릴 수 있고(상대가 나중에 받음), 텍스트도 10분 보관되므로 보낼 수 있다
// (보관을 지원하지 않는 구버전 서버면 접속 중인 상대에게만 가므로 막는다)
const peerOffline = computed(() => !isGroupRoom.value && currentRoom.value?.status === 'offline')
const peerConnecting = computed(() => currentRoom.value?.status === 'connecting')

// 다른 네트워크 기기: 전체 공유 방에는 있고 내 IP 방에는 없는 기기 (socketId 기준)
const otherNetworkDevices = computed(() => {
  const inIp = new Set(props.ipRoomDevices.map((d) => d.socketId))
  return props.globalRoomDevices.filter((d) => !inIp.has(d.socketId) && !isMeDevice(d, props.mySocketId, props.myIdentity))
})

/** 전체 공유 방이 기준 인원을 넘었을 때, 같은 네트워크 탭에서 목록에 안 보이는 다른 네트워크 기기 수 */
const rosterRef = ref(null)
const otherNetworkMore = computed(() => {
  if (props.scope !== 'ip' || !socketService.globalRoomTruncated.value) return 0
  return Math.max(0, socketService.globalRoomTotal.value - props.ipRoomDevices.length - otherNetworkDevices.value.length)
})
const reinviteDevice = computed(() => {
  const peer = isGroupRoom.value ? null : currentRoom.value?.peer
  if (!peer || !peerLeft.value) return null
  return [...props.ipRoomDevices, ...props.globalRoomDevices].find((d) =>
    !isMeDevice(d, props.mySocketId, props.myIdentity) &&
    (d.socketId === peer.socketId || sameIdentity(d.identity, peer.identity))
  ) || null
})
const reinviteState = computed(() => (reinviteDevice.value ? props.pairStates[reinviteDevice.value.socketId] || null : null))

// 1:1 연결 동작을 기기 목록(DeviceList)에 내려준다. pairEnabled가 아니면 제공하지 않아 버튼이 나타나지 않는다
if (props.pairEnabled) {
  provide(PAIR_CONTEXT_KEY, {
    states: computed(() => props.pairStates),
    invite: (device) => emit('pair-invite', device),
    cancel: (sessionId) => emit('pair-cancel', sessionId),
    confirm: (sessionId) => emit('pair-confirm', sessionId),
    incoming: computed(() => props.pairIncoming),
    open: (roomId) => emit('select-scope', scopeForPrivateRoom(roomId))
  })
}

// 파일 카드/텍스트 항목의 보낸 사람 표시(나/타인/나간 기기)에 쓰이는 문맥
provide(SENDER_CONTEXT_KEY, {
  mySocketId: toRef(props, 'mySocketId'),
  myIdentity: toRef(props, 'myIdentity'),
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
/** 서버 연결 전(기기 목록이 아직 없음)에 지난번 받을 기기 수: 연결 전에 '받을 기기 0대'를 잠깐 그렸다 지우는 일을 막는 데만 쓴다 */
const receiverHint = computed(() => {
  if (isPrerender || activeDevices.value.length > 0) return null
  const others = (readDeviceHint(props.scope)?.cards || 0) - 1
  return others > 0 ? others : null
})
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
const narrow = ref(typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_QUERY).matches : false)
let narrowMql = null
const onNarrowChange = (e) => { narrow.value = e.matches }
onMounted(() => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  narrowMql = window.matchMedia(NARROW_QUERY)
  narrow.value = narrowMql.matches
  narrowMql.addEventListener?.('change', onNarrowChange)
})
onBeforeUnmount(() => narrowMql?.removeEventListener?.('change', onNarrowChange))
const mobileScopeKind = computed(() => (isPrivateScope(props.scope) ? 'private' : props.scope === 'global' ? 'global' : 'ip'))
const mobileRoomLabel = computed(() => {
  if (currentRoom.value) return roomDisplayName(props.privateRooms, currentRoom.value.roomId, t('group.unnamed'), peerLabel) || t('group.unnamed')
  return props.scope === 'global' ? t('shareScope.global') : t('shareScope.ip')
})
// PC 탭 앞 아바타: 나를 맨 앞에, 그 뒤에 그 범위의 다른 기기
const scopeAvatars = (list) => {
  const others = (list || []).filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity) && isValidIdentity(d?.identity)).map((d) => ({ identity: d.identity }))
  return isValidIdentity(props.myIdentity) ? [{ identity: props.myIdentity }, ...others] : others
}
const mobileOthers = computed(() => activeDevices.value.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)))
const mobileIpMembers = computed(() => props.ipRoomDevices.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)))
const mobileGlobalMembers = computed(() => props.globalRoomDevices.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)))
// 내 기기 카드: 명단에 내 기기가 있으면 그것, 아직 없으면(연결 전 등) 내 정체성으로 만든다
const mobileMeDevice = computed(() => {
  const mine = activeDevices.value.find((d) => isMeDevice(d, props.mySocketId, props.myIdentity))
  if (mine) return mine
  return isValidIdentity(props.myIdentity) ? { socketId: props.mySocketId || 'me', identity: props.myIdentity } : null
})
const mobileDeviceCount = computed(() => Math.max(1, activeDevices.value.length))
function mobileSelect(sel) {
  if (sel.kind === 'private') emit('select-scope', scopeForPrivateRoom(sel.roomId))
  else emit('select-scope', sel.kind)
}
function mobileInviteQr() {
  if (currentRoom.value && isGroupRoom.value) emit('group-invite', currentRoom.value.roomId)
  else openPhoneSheet()
}
</script>

<template>
  <MobileShell
    v-if="narrow"
    :scope="scope"
    :scope-kind="mobileScopeKind"
    :room-label="mobileRoomLabel"
    :others="mobileOthers"
    :device-count="mobileDeviceCount"
    :room-rows="roomRows"
    :ip-count="ipRoomDevices.length"
    :ip-members="mobileIpMembers"
    :global-members="mobileGlobalMembers"
    :global-count="globalRoomDevices.length"
    :pair-enabled="pairEnabled"
    :my-identity="myIdentity"
    :me-device="mobileMeDevice"
    :reroll-available-at="rerollAvailableAt"
    :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
    :compose-note="peerOffline && textStorageMode === 'none' ? t('pair.offlineTextNote') : ''"
    :hide-composer="peerLeft"
    :has-files="files.length > 0"
    :show-empty="files.length === 0 && texts.length === 0 && !isLoading && !peerLeft"
    :prefill-text="prefillText"
    :storage-mode="textStorageMode"
    @select="mobileSelect"
    @invite-qr="mobileInviteQr"
    @scan-result="$emit('scan-result', $event)"
    :unread="navUnread" :nav-active-room-id="navActiveRoomId" :nav-pending="navPending"
    @seen="$emit('nav-seen', $event)"
    @create="$emit('group-create')"
    @enter-code="$emit('code-enter')"
    @reroll="$emit('reroll-identity')"
    @share-text="$emit('share-text', $event)"
    @upload-files="$emit('upload-files', $event)"
    @paste-content="$emit('paste-content')"
  >
    <template #feed>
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
        :files="files" :room-id="roomId" :is-loading="isLoading" :has-more="hasMore" :scope="scope" :uploads="uploads" :texts="texts" :loading-hint="listHint" mobile
        @remove-text="$emit('remove-text', $event)"
        @cancel-text="$emit('cancel-text', $event)"
        @unlock-text="$emit('unlock-text', $event)"
        @send-as-file="$emit('send-text-as-file', $event)"
        @clear-all-texts="$emit('clear-all-texts')"
        @copy-text="$emit('copy-text', $event)"
        @copy-image="$emit('copy-image', $event)"
        @download-file="$emit('download-file', $event)"
        @edit-file="(f, how) => $emit('edit-file', f, how)"
        @download-parallel="$emit('download-parallel', $event)"
        @copy-selected-to-clipboard="$emit('copy-selected-to-clipboard', $event)"
        @delete-file="$emit('delete-file', $event)"
        @delete-selected="$emit('delete-selected', $event)"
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
      <!-- 목록이 비면 소개·FAQ를 메인 화면에 둔다(검색엔진용 DOM 유지). 아니면 설정 > 사용법 안에 있다 -->
      <RoomRenameSheet :open="!!renameTarget" :name="renameTarget?.name || ''" @close="renameTarget = null" @save="saveRename" />
      <PhoneConnectSheet :open="phoneSheetOpen" :mode="phoneSheetMode" :qr-url="qrUrl" @close="phoneSheetOpen = false" />
    </template>
    <template #empty="{ openHelp }">
      <TextShareBox
        :scope="scope"
        :prefill="prefillText"
        :receiver-count="textReceiverCount"
        :receiver-hint="receiverHint"
        :storage-mode="textStorageMode"
        :has-items="false"
        :placeholder="t('mobile.placeholder')"
        enter-to-send
        help-hint
        hide-key-hints
        @open-help="openHelp"
        :send-label="t('mobile.send')"
        :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
        :compose-note="peerOffline && textStorageMode === 'none' ? t('pair.offlineTextNote') : ''"
        @share-text="$emit('share-text', $event)"
        @upload-files="$emit('upload-files', $event)"
        @paste-content="$emit('paste-content')"
      />
    </template>
    <template #help>
      <div class="help-extra" data-testid="help-extra">
        <div class="landing-separator border-t border-border pt-6" data-testid="landing-separator"><LandingContent mobile /></div>
        <div class="border-t border-border pt-6"><AppFooter /></div>
      </div>
    </template>
  </MobileShell>
  <div v-else class="text-text-primary pb-6">
    <AppHeader ref="headerRef" :user-count="userCount" :is-connecting="isConnecting">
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
      <div class="bleed-line-b relative flex items-stretch border-b border-border mb-3" data-testid="room-row">
        <ShareScopeTabs
          :scope="scope"
          :private-rooms="privateRooms"
          :highlight-room-id="highlightRoomId"
          :group-create="pairEnabled"
          :room-members="roomMembers"
          :ip-members="scopeAvatars(ipRoomDevices)"
          :global-members="scopeAvatars(globalRoomDevices)"
          @select="$emit('select-scope', $event)"
          @group-create="$emit('group-add')"
          @rooms-open="roomListOpen = true"
        />
        <div v-if="pairEnabled" class="relative z-30 shrink-0 ml-auto" data-testid="room-add-menu">
          <button type="button" class="min-h-[44px] min-w-[44px] px-3 rounded-none bg-transparent text-ink font-bold text-sm whitespace-nowrap" :aria-label="t('mobile.roomMenu')" aria-haspopup="menu" :aria-expanded="roomMenuOpen ? 'true' : 'false'" data-testid="room-add-button" @click="toggleRoomMenu">＋ {{ t('mobile.roomMenu') }}</button>
          <Teleport to="body">
            <template v-if="roomMenuOpen">
              <div class="fixed inset-0 z-[58]" @click="roomMenuOpen = false"></div>
              <div class="fixed z-[59] w-56 bg-surface border-2 border-ink" :style="roomMenuPos" role="menu" data-testid="room-add-menu-panel">
                <button type="button" role="menuitem" class="w-full min-h-[44px] px-4 text-left text-sm font-bold text-ink bg-transparent rounded-none" data-testid="room-menu-create" @click="roomMenuOpen = false; $emit('group-create')">{{ t('mobile.newRoomMenu') }}</button>
                <button type="button" role="menuitem" class="w-full min-h-[44px] px-4 text-left text-sm font-bold text-ink bg-transparent rounded-none border-t border-border" data-testid="room-menu-code" @click="roomMenuOpen = false; $emit('code-enter')">{{ t('mobile.enterCode') }}</button>
              </div>
            </template>
          </Teleport>
        </div>
        <button
          type="button"
          class="shrink-0 min-h-[44px] pl-2 flex items-center gap-1 rounded-none bg-transparent"
          :aria-label="t('mobile.devicesList')"
          aria-describedby="room-devices-count"
          aria-haspopup="dialog"
          data-testid="room-bar-devices-button"
          @click="devicesOpen = true"
        >
          <span id="room-devices-count" class="sr-only">{{ t('mobile.devicesCountDesc', { n: mobileOthers.length + (mobileMeDevice ? 1 : 0) }) }}</span>
          <RoomAvatars :members="[mobileMeDevice, ...mobileOthers].filter((d) => d && isValidIdentity(d.identity))" size="xs" overflow="ellipsis" highlight-first loose :max="5" />
        </button>
      </div>
      <DevicesSheet :open="devicesOpen" :devices="mobileOthers" :me="mobileMeDevice" :pairable="!isPrivateScope(scope)" :reroll-available-at="rerollAvailableAt" :other-network="scope === 'ip' ? otherNetworkDevices : []" :other-more="otherNetworkMore" @reroll="$emit('reroll-identity')" @close="devicesOpen = false" @connect="devicesOpen = false; openPhoneSheet()" />
      <p class="m-0 mb-3 text-xs text-text-secondary" data-testid="room-who-line" dir="auto">{{ scope === 'ip' ? t('mobile.descIp') : scope === 'global' ? t('mobile.descGlobal') : t('mobile.descPrivate') }}</p>

      <!-- 전체 공유 경고: 항상 상단에 분명하게 -->
      <div
        v-if="scope === 'global'"
        class="global-warning mb-4 rounded-none border border-scope-global bg-scope-global/10 p-3 text-sm text-text-primary"
        role="note"
        dir="auto"
        data-testid="global-warning"
      >
        {{ t('identity.globalWarning', { lock: t('lock.chipStart') }) }}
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
      <RoomListSheet
        :open="roomListOpen"
        :rooms="roomRows"
        @close="roomListOpen = false"
        @select="pickRoom"
        @rename="openRename"
        @leave="leaveRooms"
        @create="createFromList"
      />
      <RoomRenameSheet :open="!!renameTarget" :name="renameTarget?.name || ''" @close="renameTarget = null" @save="saveRename" />
      <PhoneConnectSheet :open="phoneSheetOpen" :mode="phoneSheetMode" :qr-url="qrUrl" @close="phoneSheetOpen = false" />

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
                @download-parallel="$emit('download-parallel', $event)"
                @copy-selected-to-clipboard="$emit('copy-selected-to-clipboard', $event)"
                @delete-file="$emit('delete-file', $event)"
                @delete-selected="$emit('delete-selected', $event)"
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
                  <TextShareBox
                    :scope="scope"
                    :prefill="prefillText"
                    :receiver-count="textReceiverCount"
                    :receiver-hint="receiverHint"
                    :storage-mode="textStorageMode"
                    :has-items="composerHasItems"
                    enter-to-send
                    help-hint
                    :send-label="t('mobile.send')"
                    @open-help="headerRef?.openHelp()"
                    :compose-disabled="peerLeft || (peerOffline && textStorageMode === 'none') || peerConnecting"
                    :compose-note="peerOffline && textStorageMode === 'none' ? t('pair.offlineTextNote') : ''"
                    @share-text="$emit('share-text', $event)"
                    @upload-files="$emit('upload-files', $event)"
                    @paste-content="$emit('paste-content')"
                  />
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
