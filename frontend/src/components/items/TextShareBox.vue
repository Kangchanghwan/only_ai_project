<script setup>
import ChevronIcon from '../icons/ChevronIcon.vue'
import { FOLDER_MAX_FILES } from '../../utils/folderSource'
/**
 * TextShareBox.vue - 텍스트 공유
 * - 직접 입력(textarea) + 공유 버튼, 보이는 붙여넣기 버튼
 * - 입력 중인 textarea에 붙여넣은 내용은 자동 전송되지 않고 일반 입력으로 남는다(App의 전역 paste 핸들러가 편집 가능 요소는 무시)
 * - 모든 본문은 텍스트 노드로만 렌더링한다 (v-html 사용 금지)
 * - 보관 방식 박스 하나: 평문/암호문 중 무엇으로 10분 보관하는지 + 받을 기기 수(0대면 들어오면 전달/전달 안 됨)
 *  . 보낸 직후 성공 문장은 화면에 고정하지 않는다(토스트·카드의 남은 시간으로 충분)
 * - 받은 텍스트 목록은 TextItemRow가 파일과 같은 한 목록(FileGallery)에서 그린다
 */
import { ref, computed, watch, nextTick, inject, onMounted, onBeforeUnmount } from 'vue'
import { useFolderStore } from '../../stores/folder'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { isPrivateScope } from '../../composables/room/useShareScope'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import { formatSizeMB } from '../../utils/fileUtils'
import PasteSection from './PasteSection.vue'
import { useLockState } from '../../composables/items/useLockState'
import LockChip from './LockChip.vue'
import LockBar from './LockBar.vue'
import NewMark from './NewMark.vue'
import { useNewMarks } from '../../composables/items/useNewMarks'
import { FOLDER_SHARE_KEY } from '../../utils/folderShareContext'
import { useLiveDraft } from '../../composables/ui/useLiveDraft'
import { draftAfterSent } from '../../utils/sentDraft'
import { linkStateKey } from '../../utils/linkState'

const { t } = useI18n()

const props = defineProps({
  scope: { type: String, default: 'ip' },
  /** 1:1 상대가 나간 방: 입력을 막는다 */
  composeDisabled: { type: Boolean, default: false },
  /** 입력 칸 안내 (예: 상대 오프라인이라 막힘, 연결이 끊겨 다시 잇는 중) */
  composeNote: { type: String, default: '' },
  /** #/send?t= 링크로 받은 텍스트. 입력란이 비어 있을 때만 채우고 자동 전송하지 않는다 */
  prefill: { type: String, default: '' },
  /** 지금 범위에서 받을 수 있는 다른 기기 수 (null이면 표시하지 않음) */
  receiverCount: { type: Number, default: null },
  /** 서버 연결 전, 지난번 받을 기기 수(1 이상). 있으면 연결 전의 '받을 기기 0대'를 그리지 않아 연결 뒤 줄이 바뀌지 않게 한다 */
  receiverHint: { type: Number, default: null },
  /** 연결 상태: '' 연결됨 | 'connecting' | 'offline' | 'lost'(쓰던 중 끊김). 연결 전에는 '받을 기기 0대' 대신 이것을 보인다 */
  linkState: { type: String, default: '' },
  /** 보내는 텍스트의 보관 방식: private(1:1 방 키) | locked(범위 잠금) | plain(평문) | none(보관 안 함) */
  storageMode: { type: String, default: 'none' },
  /** 이 범위의 한 목록(파일+텍스트)에 항목이 있는지: 없으면 입력 영역을 크게 */
  hasItems: { type: Boolean, default: false },
  /** 입력란 안내 문구 (비우면 기본 문구). 모바일 빈 화면에서만 짧은 문구를 넘긴다 */
  placeholder: { type: String, default: '' },
  /** 모바일 셸 전용: Enter로 보낸다(Shift+Enter 줄바꿈, IME 조합 중 제외) */
  enterToSend: { type: Boolean, default: false },
  /** 모바일 셸 전용: 보내기 버튼 글자 (비우면 기본 '공유') */
  sendLabel: { type: String, default: '' },
  /** 모바일 셸 전용: 아래 요약 줄을 사용법 열기 버튼으로 만든다 */
  helpHint: { type: Boolean, default: false },
  /** 모바일 셸 전용: 데스크톱 키보드 단축키 안내(Ctrl+V 등)를 숨긴다 */
  hideKeyHints: { type: Boolean, default: false }
})

const emit = defineEmits(['share-text', 'upload-files', 'paste-content', 'open-help'])

const { bg: accentBg } = useScopeAccent(() => props.scope)
const isPrivate = computed(() => isPrivateScope(props.scope))
const lockStateRef = useLockState()
const lockHelperKey = computed(() => (isPrivate.value ? 'lock.privateHelper' : 'lock.helperOff'))
const showLockHelper = computed(() => isPrivate.value || !lockStateRef.isLocked(props.scope))
const maxFileSizeMB = computed(() => import.meta.env.VITE_MAX_FILE_SIZE_MB || 5120)

// 폴더 공유(실험): 플래그가 켜지고 지원 브라우저일 때만 "파일 선택" 옆에 ▾ 메뉴가 붙는다. 아니면 버튼은 그대로
const folderShare = inject(FOLDER_SHARE_KEY, null) ?? useFolderStore().folderShare
const folderMenuOn = computed(() => !!folderShare && !!folderShare.enabled?.value)
const folderMenuOpen = ref(false)
const newMarks = useNewMarks()
const showFolderNew = computed(() => folderMenuOn.value && newMarks.isNew('folderMenu'))
watch(showFolderNew, (v) => { if (v) newMarks.noteShown('folderMenu') }, { immediate: true })
function toggleFolderMenu() {
  folderMenuOpen.value = !folderMenuOpen.value
  if (folderMenuOpen.value) newMarks.markSeen('folderMenu')
}
const folderMenuRef = ref(null)
const folderAvail = computed(() => (folderShare ? folderShare.scopeAvailability(props.scope) : 'off'))
// 고르는 중·확인 중일 때만 막는다. 공유 중이면 다른 폴더를 고를 수 있고, 시작하면 이전 공유는 끝난다
const folderBusy = computed(() => !!folderShare && (folderShare.state.value === 'scanning' || folderShare.state.value === 'pending'))
const folderReason = computed(() => {
  if (folderAvail.value === 'global') return t('folderShare.reasonGlobal')
  if (folderAvail.value === 'private') return t('folderShare.reasonPrivate')
  return ''
})
const folderErrorText = computed(() => {
  const code = folderShare?.error.value
  if (!code) return ''
  if (code === 'TOO_MANY') return t('folderShare.tooMany', { limit: FOLDER_MAX_FILES })
  if (code === 'EMPTY') return t('folderShare.empty')
  if (code === 'LOCK_ON') return t('folderShare.lockOn')
  return t('folderShare.failed')
})
function onDocClick(e) {
  if (folderMenuOpen.value && folderMenuRef.value && !folderMenuRef.value.contains(e.target)) folderMenuOpen.value = false
}
useEventListener(document, 'click', onDocClick)
function chooseFilesFromMenu() {
  folderMenuOpen.value = false
  openFileDialog()
}
function startFolderFromMenu() {
  if (folderAvail.value !== 'ok' || folderBusy.value) return
  folderMenuOpen.value = false
  folderShare.begin()
}

// 파일 올리기: 상자 전체가 드롭 대상
const fileInputRef = ref(null)
const isDragging = ref(false)
let dragDepth = 0

function openFileDialog() {
  fileInputRef.value?.click()
}

function handleFileSelect(event) {
  const files = event.target.files
  if (files && files.length > 0) {
    emit('upload-files', Array.from(files))
    // 같은 파일을 다시 고를 수 있게 초기화
    event.target.value = ''
  }
}

/** 파일을 끌고 있을 때만 반응한다(글자를 끌어다 입력란에 놓는 동작은 그대로 둔다) */
function isFileDrag(event) {
  const types = event.dataTransfer?.types
  return !types || Array.from(types).includes('Files')
}

function handleDragEnter(event) {
  if (!isFileDrag(event)) return
  event.preventDefault()
  dragDepth += 1
  isDragging.value = true
}

function handleDragOver(event) {
  if (!isFileDrag(event)) return
  event.preventDefault()
  isDragging.value = true
}

function handleDragLeave(event) {
  if (!isFileDrag(event)) return
  event.preventDefault()
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) isDragging.value = false
}

function handleDrop(event) {
  dragDepth = 0
  isDragging.value = false
  const files = event.dataTransfer?.files
  if (files && files.length > 0) {
    event.preventDefault()
    emit('upload-files', Array.from(files))
  }
}

const willQueue = computed(() => props.storageMode !== 'none')
const storageLabel = computed(() => {
  if (props.storageMode === 'none') return t('text.storageNone')
  if (isPrivate.value) return t('text.keepLinePrivate')
  return props.scope === 'global' ? t('text.keepLine') : t('text.keepLineIp')
})


const draft = ref('')
const live = useLiveDraft(draft)
// 잠금 비밀번호 입력 줄이 열려 있으면 좁은 화면에서도 도구 줄이 줄바꿈된다
const lockEditing = ref(false)
const sending = ref(false)
/** 링크로 채운 내용인지 (안내 문구 표시용) */
const fromLink = ref(false)
/** 마지막 공유 결과: 화면과 보조기술·브라우저 에이전트가 성공 여부를 확인할 수 있게 글자로 남긴다 */
const lastResult = ref('')
const inputRef = ref(null)

watch(() => props.prefill, async (v) => {
  if (!v || draft.value.trim()) return
  draft.value = v
  fromLink.value = true
  await nextTick()
  inputRef.value?.focus?.()
}, { immediate: true })

/** 한 줄로 시작해 입력에 따라 최대 약 6줄까지 늘어난다 */
function autoGrow() {
  const el = inputRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`
}
watch(draft, () => nextTick(autoGrow))
watch(() => props.hasItems, () => nextTick(autoGrow))

/** 공유 버튼: 빈 입력은 무시. 부모가 done(ok)로 결과를 알려주면 성공 시에만 입력을 비운다. */
function submit() {
  const content = draft.value.trim()
  if (!content || sending.value) return
  sending.value = true
  // 실패한 뒤 '다시 시도'로 성공하면 done이 한 번 더 온다
  let sent = false
  const done = (ok) => {
    if (sent) return
    sent = ok
    sending.value = false
    if (ok) {
      draft.value = draftAfterSent(draft.value, content)
      live.markSent()
      fromLink.value = false
    }
    lastResult.value = ok ? 'ok' : 'fail'
  }
  emit('share-text', { content, done })
}

function onKeydown(event) {
  if (props.enterToSend && event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && !(event.shiftKey && !event.ctrlKey && !event.metaKey)) {
    event.preventDefault()
    submit()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    submit()
  }
}

</script>

<template>
  <div class="min-w-0" data-testid="text-composer">
    <!-- 통합 보내기 상자: 위는 입력란, 아래는 도구 줄. 상자 전체가 파일 드롭 대상 -->
    <div
      class="relative rounded-none border-2 border-ink bg-surface focus-within:outline focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-ink"
      data-testid="send-box"
      @dragenter="handleDragEnter"
      @dragover="handleDragOver"
      @dragleave="handleDragLeave"
      @drop="handleDrop"
    >
      <LockBar v-if="!isPrivate" :scope="scope" :text-locked="storageMode !== 'none'" />
      <form class="contents" id="text-compose-form" data-testid="text-compose" @submit.prevent="submit">
        <label class="sr-only" for="text-share-input">{{ t('text.share') }}</label>
        <textarea
          id="text-share-input"
          ref="inputRef"
          :value="draft"
          rows="1"
          class="block w-full min-w-0 max-h-[150px] resize-none overflow-y-auto rounded-none border-0 outline-none text-text-primary text-sm px-3 py-3 leading-5 placeholder:text-text-secondary"
          :class="hasItems ? 'min-h-[48px] bg-surface' : 'min-h-[100px] sm:min-h-[140px] bg-tint'"
          :placeholder="placeholder || t('send.placeholder')"
          :title="hideKeyHints ? undefined : t('text.autoShareHint')"
          :aria-label="t('text.share')"
          data-testid="text-input"
          :disabled="composeDisabled"
          v-bind="live.handlers"
          @keydown="onKeydown"
        ></textarea>
      </form>

      <!-- 도구 줄: 파일 선택 · 붙여넣기 · 잠금 · 공유 (모바일은 두 줄) -->
      <div class="flex items-center gap-1.5 sm:gap-2 p-2 border-t border-border" :class="lockEditing ? 'flex-wrap' : 'flex-nowrap sm:flex-wrap'" data-testid="send-toolbar">
        <input ref="fileInputRef" type="file" multiple class="sr-only" tabindex="-1" aria-hidden="true" :aria-label="t('file.inputLabel')" data-testid="file-input" @change="handleFileSelect" @click.stop />
        <!-- 파일 선택 + ▾ : 한 덩어리 분할 버튼. 폴더 메뉴가 없으면 래퍼는 display:contents 라 지금과 같은 배치 -->
        <div
          ref="folderMenuRef"
          class="order-1 relative min-w-0"
          :class="folderMenuOn ? 'flex flex-1 sm:flex-none items-stretch' : 'contents'"
          :data-testid="folderMenuOn ? 'folder-menu-wrap' : undefined"
        >
          <button
            type="button"
            class="order-1 min-w-[44px] max-sm:[container-type:inline-size] flex-1 sm:flex-none min-h-[44px] px-2 sm:px-4 rounded-none text-on-accent font-extrabold text-sm whitespace-nowrap inline-flex items-center justify-center gap-2"
            :class="accentBg"
            data-testid="choose-files"
            :aria-label="t('file.chooseFiles')"
            @click="openFileDialog"
          >
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg><span class="truncate max-sm:@max-[4rem]:hidden min-w-0">{{ t('file.chooseFiles') }}</span>
          </button>
          <template v-if="folderMenuOn">
            <!-- 같은 색 바탕 위의 얇은 세로 구분선 -->
            <span class="order-2 flex items-center" :class="accentBg" aria-hidden="true"><span class="block w-px h-5 bg-on-accent/35"></span></span>
            <button
              type="button"
              class="relative order-2 min-w-[44px] min-h-[44px] rounded-none text-on-accent font-extrabold text-sm inline-flex items-center justify-center shadow-[inset_0_0_0_999px_rgba(0,0,0,0.08)] hover:shadow-[inset_0_0_0_999px_rgba(0,0,0,0.14)]"
              :class="accentBg"
              :aria-label="t('folderShare.menuAria')"
              aria-haspopup="menu"
              :aria-expanded="folderMenuOpen"
              data-testid="folder-menu-toggle"
              @click.stop="toggleFolderMenu"
            ><ChevronIcon :dir="folderMenuOpen ? 'up' : 'down'" :size="16" /><NewMark v-if="showFolderNew" /><span v-if="showFolderNew" class="sr-only">{{ t('common.newFeature') }}</span></button>
            <div v-if="folderMenuOpen" class="absolute left-0 top-full mt-1 z-20 w-64 max-w-[80vw] border border-border bg-surface flex flex-col" role="menu" data-testid="folder-menu">
              <button type="button" role="menuitem" class="min-h-[44px] px-3 text-left text-sm text-ink hover:bg-tint" data-testid="folder-menu-files" @click="chooseFilesFromMenu">{{ t('file.chooseFiles') }}</button>
              <button
                type="button"
                role="menuitem"
                class="min-h-[44px] px-3 text-left text-sm text-ink hover:bg-tint disabled:opacity-50 disabled:cursor-not-allowed"
                :disabled="folderAvail !== 'ok' || folderBusy"
                :aria-disabled="folderAvail !== 'ok' || folderBusy"
                data-testid="folder-menu-folder"
                @click="startFolderFromMenu"
              >{{ t('folderShare.menuFolder') }}</button>
              <p v-if="folderReason" class="m-0 px-3 pb-2 text-xs text-text-secondary" data-testid="folder-menu-reason">{{ folderReason }}</p>
            </div>
          </template>
        </div>
        <button
          type="submit"
          form="text-compose-form"
          class="order-4 shrink-0 sm:ml-auto min-h-[44px] px-3 sm:px-6 rounded-none bg-ink text-on-ink font-extrabold text-sm whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="composeDisabled || !draft.trim() || sending"
          :title="hideKeyHints ? undefined : t('send.shortcutHint')"
          :aria-keyshortcuts="hideKeyHints ? undefined : 'Control+Enter Meta+Enter'"
          :data-locked="storageMode === 'locked' ? 'true' : undefined"
          data-testid="text-share-button"
        >{{ sendLabel || t('file.share') }}</button>
        <!-- 모바일 줄바꿈: 첫 줄은 파일 선택 + 공유 -->
        <PasteSection class="order-2 shrink-0" :hide-key-hints="hideKeyHints" @paste-content="emit('paste-content')" />
        <LockChip v-if="!isPrivate" :scope="scope" class="order-3 shrink-0" @editing="lockEditing = $event" />
        <span v-else class="order-3 shrink-0 min-h-[44px] min-w-[44px] justify-center px-2.5 sm:px-4 whitespace-nowrap rounded-none border-2 text-sm font-bold inline-flex items-center gap-2 border-scope-private bg-transparent text-scope-private cursor-default select-none" role="note" aria-disabled="true" :title="t('lock.privateHelper')" data-testid="private-lock-badge"><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span class="hidden sm:inline">{{ t('lock.autoBadge') }}</span><span class="sm:hidden">{{ t('lock.autoBadgeShort') }}</span></span>
      </div>

      <p v-if="showLockHelper" class="m-0 px-3 pb-2 text-[11px] text-text-secondary" data-testid="lock-helper" :title="isPrivate ? t('lock.privateHelper') : undefined">{{ t(lockHelperKey) }}</p>

      <!-- 파일을 끌어 올려 둘 때 -->
      <div
        v-if="isDragging"
        class="absolute inset-0 z-10 pointer-events-none flex items-center justify-center text-center px-4 rounded-none border-2 border-dashed border-ink bg-tint/95 text-ink font-extrabold text-base"
        data-testid="send-drop-overlay"
      >{{ t('dropOverlay.title') }}</div>
    </div>
    <p v-if="folderErrorText" class="m-0 mt-2 text-xs text-primary" role="alert" data-testid="folder-error">{{ folderErrorText }}</p>
    <p v-if="composeNote" class="m-0 mt-2" :class="linkState === 'lost' ? 'text-sm font-bold text-text-primary' : 'text-xs text-text-secondary'" role="status" data-testid="text-compose-note">{{ composeNote }}</p>
    <!-- 페이지 어디서나 붙여넣기 자동 공유 안내는 스크린리더용 -->
    <p v-if="!hideKeyHints" class="sr-only" data-testid="text-autoshare-hint">{{ t('text.autoShareHint') }}</p>
    <p v-if="fromLink" class="m-0 mt-2 text-xs font-semibold text-text-primary" data-testid="text-prefill-note">{{ t('text.prefillNote') }}</p>
    <!-- 결과는 보조기술·브라우저 에이전트용으로 남긴다. 성공은 토스트로 보이므로 화면에는 실패만 -->
    <p
      class="m-0 mt-2 text-xs text-text-secondary"
      :class="{ 'sr-only': lastResult !== 'fail' }"
      role="status"
      aria-live="polite"
      data-testid="text-share-result"
    >{{ lastResult === 'ok' ? t('text.sentStatus') : lastResult === 'fail' ? t('text.sendFailedStatus') : '' }}</p>
    <!-- 상자 아래 작은 한 줄: 보관 기간 · 파일 한도 (받을 기기가 없을 때만 전달 안내를 덧붙인다) -->
    <component :is="helpHint ? 'button' : 'div'" :type="helpHint ? 'button' : undefined" :class="helpHint ? 'mt-1 min-h-[44px] w-full py-2 text-left bg-transparent rounded-none' : 'mt-2'" class="text-xs text-text-secondary" dir="auto" @click="helpHint && emit('open-help')" data-testid="text-storage" :data-mode="storageMode">
      <template v-if="!composeDisabled">
        <span data-testid="text-storage-label">{{ storageLabel }}</span>
        <span aria-hidden="true"> · </span>
      </template>
      <span data-testid="upload-limit">{{ t('file.limitShort', { size: formatSizeMB(maxFileSizeMB) }) }}</span>
      <span v-if="!composeDisabled && linkState" data-testid="text-link-state" :data-state="linkState"> · {{ t(linkStateKey(linkState)) }}</span>
      <span
        v-else-if="!composeDisabled && receiverCount === 0 && !(receiverHint > 0)"
        class="tabular-nums"
        :class="{ 'font-semibold text-text-primary': !willQueue }"
        data-testid="text-receivers"
        :data-state="willQueue ? 'queued' : 'nobody'"
      > · {{ t('text.receiversCount', { count: 0 }) }} · {{ willQueue ? t('text.deliverOnJoin') : t('text.notDelivered') }}</span>
      <template v-if="helpHint"><span aria-hidden="true"> · </span><span class="inline-flex items-center font-bold text-ink" data-testid="help-hint">{{ t('mobile.helpHint') }}<ChevronIcon dir="right" :size="16" /></span></template>
    </component>
  </div>
</template>
