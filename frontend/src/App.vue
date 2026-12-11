<script setup>
/**
 * App.vue - 메인 애플리케이션 컴포넌트 (레이아웃 선택·초기화·최상위 시트 배치만)
 *
 * 처리 함수와 watch 는 composables/app/ 의 기능별 구간(useXxx)으로 나눴다. 구간들은 ctx(앱 컨텍스트 객체)로
 * 이름을 주고받으며 위에서 아래 순서로 한 번씩 실행된다 (원래 한 파일에 있던 순서 그대로).
 */
import { defineAsyncComponent } from 'vue'
import { isPrivateScope, privateRoomIdOfScope } from './composables/useShareScope'
import { isGroupRoomId } from './utils/groupRoom'
import WindowDropOverlay from './components/WindowDropOverlay.vue'
import { cancelUpload, cancelAllUploads } from './utils/uploadProgress'
import { t } from './i18n/translate'
import RoomScreen from './components/RoomScreen.vue'
import ConfirmSheet from './components/mobile/ConfirmSheet.vue'
import NotificationToast from './components/NotificationToast.vue'
import { runAppSections } from './composables/app'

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

const ctx = runAppSections({})
const {
  roomManager,
  fileManager,
  clipboard,
  socket,
  notification,
  download,
  shareScope,
  publicGuard,
  isConnecting,
  initialTextsLoading,
  privateRooms,
  handleRerollIdentity,
  currentRoute,
  qrHost,
  pairFlow,
  incomingSession,
  isMobile,
  handleRenameRoom,
  handleLeaveRooms,
  groupRooms,
  legacyStatus,
  legacyPeerName,
  handlePrivateLeave,
  activeRoomId,
  visibleFiles,
  visibleTexts,
  textReceiverCount,
  textStorageMode,
  handleUploadFiles,
  handleCopyImage,
  FileEditSheet,
  editSheet,
  onSelectScope,
  handleEditFile,
  handleDownloadFile,
  multiDownload,
  handleDownloadParallel,
  handleCopySelectedToClipboard,
  prefillText,
  handleShareText,
  undoToast,
  undoPendingDelete,
  handleRemoveText,
  handleCancelQueuedText,
  handleSendTextAsFile,
  handleUnlockText,
  handleClearAllTexts,
  handleCopyText,
  handlePasteContent,
  handleDeleteFile,
  confirmSheet,
  answerConfirm,
  handleDeleteSelected,
  handleClearStorage,
  handleLoadMore,
  isShareConfirmOpen,
  shareConfirmSummary,
  handleShareConfirm,
  handleShareCancel,
  qrArrival,
  handleScanResult
} = ctx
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
