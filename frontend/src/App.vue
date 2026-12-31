<script setup>
import { lazyComponent } from './utils/lazyComponent'
/**
 * App.vue - 메인 애플리케이션 컴포넌트 (레이아웃 선택·초기화·최상위 시트 배치만)
 *
 * 처리 함수와 watch 는 composables/app/ 의 기능별 구간(useXxx)으로 나눴다. 구간들은 ctx(앱 컨텍스트 객체)로
 * 이름을 주고받으며 위에서 아래 순서로 한 번씩 실행된다 (원래 한 파일에 있던 순서 그대로).
 */
import { provide } from 'vue'
import { useShownOnce } from './composables/ui/useShownOnce'
import { GROUP_INVITE_CONTEXT_KEY } from './utils/groupInviteContext'
import { isPrivateScope, privateRoomIdOfScope } from './composables/room/useShareScope'
import { isGroupRoomId } from './utils/groupRoom'
import WindowDropOverlay from './components/items/WindowDropOverlay.vue'
import { cancelUpload, cancelAllUploads } from './utils/uploadProgress'
import { t } from './i18n/translate'
import RoomScreen from './components/room/RoomScreen.vue'
import ConfirmSheet from './components/mobile/ConfirmSheet.vue'
import NotificationToast from './layouts/NotificationToast.vue'
import { runAppSections } from './composables/app'
import { useAppStore } from './stores/app'

const DownloadPage = lazyComponent(() => import('./components/items/DownloadPage.vue'))
const LockedLinkPage = lazyComponent(() => import('./components/items/LockedLinkPage.vue'))
const PublicShareConfirm = lazyComponent(() => import('./components/sheets/PublicShareConfirm.vue'))
const PairRequestSheet = lazyComponent(() => import('./components/sheets/PairRequestSheet.vue'))
const PairConfirmSheet = lazyComponent(() => import('./components/sheets/PairConfirmSheet.vue'))
const GroupInviteSheet = lazyComponent(() => import('./components/sheets/GroupInviteSheet.vue'))
const GroupInviteRequestSheet = lazyComponent(() => import('./components/sheets/GroupInviteRequestSheet.vue'))
const LegacyInviteSheet = lazyComponent(() => import('./components/sheets/LegacyInviteSheet.vue'))
const MultiDownloadSheet = lazyComponent(() => import('./components/sheets/MultiDownloadSheet.vue'))
const GroupJoinSheet = lazyComponent(() => import('./components/sheets/GroupJoinSheet.vue'))
const RoomAddSheet = lazyComponent(() => import('./components/sheets/RoomAddSheet.vue'))
const PictureCodeEnterSheet = lazyComponent(() => import('./components/sheets/PictureCodeEnterSheet.vue'))
const ShareConfirmSheet = lazyComponent(() => import('./components/sheets/ShareConfirmSheet.vue'))

const ctx = runAppSections({})
useAppStore().setContext(ctx)
const {
  roomManager, socket, notification, download, shareScope, publicGuard, privateRooms, currentRoute, qrHost, pairFlow,
  carryChoices, respondPair, incomingSession, isMobile, groupRooms, groupInvite, groupInviteCandidates, groupInviteContext, legacyStatus, legacyPeerName, handleUploadFiles, FileEditSheet, EditStartSheet, editStart, handleEditLocal, editSheet,
  multiDownload, undoToast, undoPendingDelete, confirmSheet, answerConfirm, isShareConfirmOpen, shareConfirmSummary,
  handleShareConfirm, handleShareCancel
} = ctx
provide(GROUP_INVITE_CONTEXT_KEY, groupInviteContext)
// 시트는 처음 필요할 때 코드를 불러와 마운트한다(첫 화면에서 13개 시트 청크를 받지 않는다). 한 번 열린 뒤에는 닫힘 애니메이션을 위해 유지
const shownPublicShareConfirm = useShownOnce(() => publicGuard.isOpen.value)
const shownPairRequestSheet = useShownOnce(() => incomingSession.value || pairFlow.announcement.value)
const shownPairConfirmSheet = useShownOnce(() => pairFlow.confirming.value)
const shownGroupInviteSheet = useShownOnce(() => groupRooms.inviteSheet.value)
const shownGroupInviteRequestSheet = useShownOnce(() => groupInvite.incoming.value)
const shownRoomAddSheet = useShownOnce(() => groupRooms.choiceSheet.value)
const shownPictureCodeEnterSheet = useShownOnce(() => groupRooms.enterSheet.value)
const shownMultiDownloadSheet = useShownOnce(() => multiDownload.sheet.value)
const shownLegacyInviteSheet = useShownOnce(() => groupRooms.legacySheet.value)
const shownGroupJoinSheet = useShownOnce(() => groupRooms.joinSheet.value)
const shownShareConfirmSheet = useShownOnce(() => isShareConfirmOpen.value)
</script>


<template>
  <div id="app">
    <ConfirmSheet :open="!!confirmSheet" :title="confirmSheet?.title || ''" :body="confirmSheet?.body || ''" :ok-label="confirmSheet?.ok || ''" :cancel-label="confirmSheet?.cancel || ''" :choices="confirmSheet?.choices || null" @ok="answerConfirm(true, $event)" @cancel="answerConfirm(false)" />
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
      <RoomScreen v-else />

      <!-- 창 전체 드롭 -->
      <WindowDropOverlay
        :disabled="isMobile"
        :enabled="roomManager.roomIds.value.length > 0"
        :blocked="isShareConfirmOpen || publicGuard.isOpen.value || !!pairFlow.confirming.value || !!incomingSession || !!groupRooms.inviteSheet.value || !!groupRooms.joinSheet.value || !!groupRooms.legacySheet.value || groupRooms.choiceSheet.value || groupRooms.enterSheet.value"
        :scope-kind="isGroupRoomId(privateRoomIdOfScope(shareScope.scope.value)) ? 'group' : isPrivateScope(shareScope.scope.value) ? 'private' : shareScope.scope.value"
        @drop-files="handleUploadFiles"
      />

      <!-- 알림 토스트 -->
      <NotificationToast :message="notification.notification.value" :undo="undoToast || notification.action.value" @undo="undoToast ? undoPendingDelete() : notification.runAction()" />

      <PublicShareConfirm v-if="shownPublicShareConfirm"
        :is-open="publicGuard.isOpen.value"
        @confirm="publicGuard.accept()"
        @cancel="publicGuard.cancel()"
      />

      <!-- 1:1 연결: 받은 요청 / 그림 확인 -->
      <PairRequestSheet v-if="shownPairRequestSheet"
        :session="incomingSession"
        :carry="carryChoices"
        :announcement="pairFlow.announcement.value"
        @respond="respondPair"
        @cancel="pairFlow.cancel(incomingSession?.sessionId)"
      />
      <PairConfirmSheet v-if="shownPairConfirmSheet"
        :session="pairFlow.confirming.value"
        :me="{ identity: socket.myIdentity.value }"
        @confirm="pairFlow.confirm"
        @cancel="pairFlow.cancelConfirming"
      />

      <!-- 그룹 방: 초대 QR / 입장 확인 (링크를 열어도 이 시트에서 "들어가기"를 눌러야 들어간다) -->
      <GroupInviteSheet v-if="shownGroupInviteSheet"
        :sheet="groupRooms.inviteSheet.value"
        :tab="groupRooms.inviteTab.value"
        :code-state="groupRooms.codeState.value"
        :other-network="groupInviteCandidates"
        @close="groupRooms.closeInvite"
        @copy="groupRooms.copyInviteLink"
        @copy-command="groupRooms.copyTerminalCommand"
        @tab="groupRooms.selectInviteTab"
        @code-renew="groupRooms.renewCode"
        @code-decide="groupRooms.decideCode"
      />
      <!-- 그룹 방 초대를 받았을 때(다른 네트워크 기기가 "이 방에 초대"를 눌렀다) -->
      <GroupInviteRequestSheet v-if="shownGroupInviteRequestSheet" :request="groupInvite.incoming.value" @respond="groupInvite.respond" @cancel="groupInvite.cancel" />
      <RoomAddSheet v-if="shownRoomAddSheet" :open="groupRooms.choiceSheet.value" @close="groupRooms.closeChoice" @create="groupRooms.createFromChoice" @enter="groupRooms.openEnter" />
      <PictureCodeEnterSheet v-if="shownPictureCodeEnterSheet"
        :open="groupRooms.enterSheet.value"
        :status="groupRooms.enterState.value.status"
        :warn="groupRooms.enterState.value.warn"
        :retry-after-sec="groupRooms.enterState.value.retryAfterSec"
        @close="groupRooms.closeEnter"
        @submit="groupRooms.submitCode"
        @cancel="groupRooms.cancelEnter"
      />
      <MultiDownloadSheet v-if="shownMultiDownloadSheet" :sheet="multiDownload.sheet.value" @close="multiDownload.close" @run="multiDownload.run" />
      <LegacyInviteSheet v-if="shownLegacyInviteSheet"
        :sheet="groupRooms.legacySheet.value"
        :status="legacyStatus"
        :peer-name="legacyPeerName"
        :mine-qr-url="qrHost.roomQrUrl.value || ''"
        @mine-shown="groupRooms.trackRoomQrOpen('private')"
        @arrived="groupRooms.legacyArrived(legacyPeerName)"
        @close="groupRooms.closeLegacy" @create="groupRooms.createFromLegacy" />
      <GroupJoinSheet v-if="shownGroupJoinSheet" :sheet="groupRooms.joinSheet.value" @confirm="groupRooms.confirmJoin" @cancel="groupRooms.cancelJoin" />

      <FileEditSheet v-if="editSheet" :file="editSheet.file" :tool="editSheet.tool" :scope="editSheet.scope" :hooks="editSheet.hooks" :name-hint="editSheet.nameHint" :edit-meta="editSheet.meta" @close="editSheet = null" />

      <EditStartSheet v-if="editStart && !editSheet" :tool="editStart" @pick="handleEditLocal($event, 'link')" @close="editStart = null" />

      <!-- 모바일 Share Sheet 공유 확인 시트 -->
      <ShareConfirmSheet v-if="shownShareConfirmSheet"
        :is-open="isShareConfirmOpen"
        :file-count="shareConfirmSummary.fileCount"
        :has-text="shareConfirmSummary.hasText"
        :file-names="shareConfirmSummary.fileNames"
        :text="shareConfirmSummary.text"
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
