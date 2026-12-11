<script setup>
/**
 * RoomScreen - 방 화면 컨테이너. App.vue 가 만든 서비스·처리 함수(앱 컨텍스트 저장소)를 직접 읽어
 * 화면 전용 RoomScreenView 에 props·이벤트로 이어 준다. App.vue 는 이 컴포넌트에 아무 props 도 내리지 않는다.
 */
import { t } from '../i18n/translate'
import { cancelUpload, cancelAllUploads } from '../utils/uploadProgress'
import { useAppStore } from '../stores/app'
import RoomScreenView from './RoomScreenView.vue'

const {
  activeRoomId, fileManager, groupRooms, handleCancelQueuedText, handleClearAllTexts, handleClearStorage,
  handleCopyImage, handleCopySelectedToClipboard, handleCopyText, handleDeleteFile, handleDeleteSelected,
  handleDownloadFile, handleDownloadParallel, handleEditFile, handleLeaveRooms, handleLoadMore,
  handlePasteContent, handlePrivateLeave, handleRemoveText, handleRenameRoom, handleRerollIdentity,
  handleScanResult, handleSendTextAsFile, handleShareText, handleUnlockText, handleUploadFiles,
  initialTextsLoading, isConnecting, notification, onSelectScope, pairFlow, prefillText, privateRooms,
  qrArrival, qrHost, shareScope, socket, textReceiverCount, textStorageMode, visibleFiles, visibleTexts
} = useAppStore().ctx
</script>

<template>
  <RoomScreenView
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
    :nav-active-room-id="activeRoomId"
    :nav-pending="!!pairFlow.incoming.value || !!groupRooms.joinSheet.value"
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
</template>
