<script setup>
/**
 * RoomScreen - 방 화면 컨테이너. App.vue 가 만든 서비스·처리 함수(앱 컨텍스트 저장소)를 직접 읽어
 * 화면 전용 RoomScreenView 에 props·이벤트로 이어 준다. App.vue 는 이 컴포넌트에 아무 props 도 내리지 않는다.
 */
import { t } from '../../i18n/translate'
import { cancelUpload, cancelAllUploads } from '../../utils/uploadProgress'
import { useAppStore } from '../../stores/app'
import { onBeforeUnmount, ref, watch, watchEffect, unref } from 'vue'
import { useRoomViewStore } from '../../stores/roomView'
import RoomScreenView from './RoomScreenView.vue'

const {
  activeRoomId, fileManager, groupRooms, handleCancelQueuedText, handleClearAllTexts, handleClearStorage,
  handleCopyImage, handleCopySelectedToClipboard, handleCopyText, handleDeleteFile, handleDeleteSelected,
  handleDownloadFile, handleDownloadParallel, handleEditFile, handleEditLocal, handleConvertPdf, handleLeaveRooms, handleLoadMore,
  handlePasteContent, handlePrivateLeave, handleRemoveText, handleRenameRoom, handleRerollIdentity,
  handleScanResult, handleSendTextAsFile, handleShareText, handleUnlockText, handleUploadFiles,
  connectFailed, initialTextsLoading, isConnecting, notification, onSelectScope, pairFlow, prefillText, privateRooms,
  qrArrival, qrHost, roomManager, shareScope, socket, textReceiverCount, textStorageMode, visibleFiles, visibleTexts
} = useAppStore().ctx

// 연결·기기·방·1:1 상태는 props 로 내리지 않고 저장소(stores/roomView.js)에 맞춰 둔다. 화면(RoomScreenView)이 거기서 읽는다
const { setView } = useRoomViewStore()
// 쓰던 중 연결이 끊긴 상태. 금방 돌아오는 순간 끊김(화면 전환 등)은 알리지 않는다
const LINK_LOST_DELAY_MS = 1500
const linkLost = ref(false)
let linkTimer = null
watch(() => unref(socket.isConnected), (connected) => {
  clearTimeout(linkTimer)
  if (connected !== false) linkLost.value = false
  else linkTimer = setTimeout(() => { linkLost.value = true }, LINK_LOST_DELAY_MS)
})
onBeforeUnmount(() => clearTimeout(linkTimer))
watchEffect(() => {
  setView({
    textReceiverCount: unref(textReceiverCount),
    textStorageMode: unref(textStorageMode),
    userCount: socket.usersInRoom.value,
    isConnecting: unref(isConnecting),
    // 프리렌더에는 '연결 중'이 구워지지 않게 비워 둔다
    linkState: roomManager.roomIds.value.length > 0 || window.__PRERENDER__ ? (linkLost.value && !window.__PRERENDER__ ? 'lost' : '') : (unref(connectFailed) ? 'offline' : 'connecting'),
    hasMore: fileManager.hasMoreForRoom(unref(activeRoomId)),
    ipRoomDevices: socket.ipRoomDevices.value,
    globalRoomDevices: socket.globalRoomDevices.value,
    qrUrl: qrHost.qrUrl.value,
    roomQrUrl: qrHost.roomQrUrl.value || '',
    qrPinnedDevice: qrArrival.pinned.value,
    myIdentity: socket.myIdentity.value,
    mySocketId: socket.mySocketId.value,
    rerollAvailableAt: socket.rerollAvailableAt.value,
    pairEnabled: pairFlow.enabled,
    privateRooms: privateRooms.rooms,
    privateDevices: socket.privateRoomDevices?.value ?? {},
    pairStates: pairFlow.pairStates.value,
    pairIncoming: pairFlow.incoming.value,
    navActiveRoomId: unref(activeRoomId),
    navPending: !!pairFlow.incoming.value || !!groupRooms.joinSheet.value,
    highlightRoomId: pairFlow.highlightRoomId.value
  })
})
</script>

<template>
  <RoomScreenView
    :room-id="activeRoomId"
    :files="visibleFiles"
    :texts="visibleTexts"
    :is-loading="fileManager.isLoading.value || isConnecting || initialTextsLoading"
    :scope="shareScope.scope.value"
    @pair-invite="pairFlow.invite"
    @pair-cancel="pairFlow.cancel"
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
    @copy-image="handleCopyImage"
    @upload-files="handleUploadFiles"
    @select-scope="onSelectScope"
    @download-file="handleDownloadFile"
    @edit-file="handleEditFile"
    @edit-local="(f) => handleEditLocal(f, 'empty_state')"
    @convert-pdf="handleConvertPdf"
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
</template>
