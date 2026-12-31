<script setup>
import { lazyComponent } from '../../utils/lazyComponent'
import { isEditableTarget } from '../../utils/editable'
import { ref, computed, watch, onMounted, onUnmounted, inject, nextTick } from 'vue'
import { useFolderStore } from '../../stores/folder'
import { useEventListener, useStorage } from '@vueuse/core'
import DownloadControls from './DownloadControls.vue'
import PcBottomBar from './PcBottomBar.vue'
import SelectionBar from '../mobile/SelectionBar.vue'
import { useSelection } from '../../composables/items/useSelection'
import { MOBILE_SELECT_KEY } from '../../utils/mobileSelectContext'
import { useEscapeClose } from '../../composables/ui/useEscapeClose'
import FileCard from './FileCard.vue'
const LockedFileCard = lazyComponent(() => import('./LockedFileCard.vue'))
import TextItemRow from './TextItemRow.vue'
import FolderFrame from './FolderFrame.vue'
import { FOLDER_SHARE_KEY } from '../../utils/folderShareContext'
import { groupFolderItems } from '../../utils/groupFolderItems'
import { useI18n } from 'vue-i18n'
import TransferProgress from './TransferProgress.vue'
import { createEnterStagger } from '../../utils/enterStagger'

// 폴더 공유 엔진 (App 이 provide. 없으면 폴더 공유 UI 는 전혀 나오지 않는다)
const folderShare = inject(FOLDER_SHARE_KEY, null) ?? useFolderStore().folderShare
const folderTopState = computed(() => folderShare?.state.value || 'idle')

const props = defineProps({
  /** 모바일 셸 전용: 선택 바에서 자동 저장·전체 삭제를 ⋯ 메뉴로 옮긴다 */
  mobile: { type: Boolean, default: false },
  /** 받은 텍스트: 파일과 한 목록에 시간순(최신 먼저)으로 섞어 보여 준다. 선택·일괄 작업 대상은 아니다 */
  texts: {
    type: Array,
    default: () => []
  },
  files: {
    type: Array,
    default: () => []
  },
  isLoading: {
    type: Boolean,
    default: false
  },
  roomId: {
    type: String,
    required: true
  },
  hasMore: {
    type: Boolean,
    default: false
  },
  scope: {
    type: String,
    default: 'ip'
  },
  /** 진행 중인 업로드/다운로드 (App.vue가 관리). 보내기 영역 바로 아래에 inline으로 그린다 */
  uploads: {
    type: Map,
    default: () => new Map()
  },
  /** 로딩 자리 표시를 지난번 목록과 같은 크기로: { rows 줄 수, hasTexts "모든 텍스트 삭제" 줄 자리 }. 모르면 null(두 줄) */
  loadingHint: {
    type: Object,
    default: null
  }
})

const emit = defineEmits([
  'copy-image',
  'download-file',
  'edit-file',
  'convert-pdf',
  'download-parallel',
  'copy-selected-to-clipboard',
  'delete-file',
  'delete-selected',
  'clear-storage',
  'load-more',
  'cancel-upload',
  'cancel-all',
  'remove-text',
  'cancel-text',
  'unlock-text',
  'send-as-file',
  'clear-all-texts',
  'copy-text'
])

const { t } = useI18n()

function toMs(v) {
  if (typeof v === 'number') return v
  const n = Date.parse(v)
  return Number.isNaN(n) ? 0 : n
}

/**
 * 파일(created)과 텍스트(timestamp)를 한 목록으로: 최신 먼저.
 * 파일은 받은 순서(이미 최신 먼저)를 그대로 두고, 텍스트만 시각순으로 정렬해 두 줄을 합친다(안정 병합)
 */
const items = computed(() => {
  const fs = props.files.map((file) => ({ kind: 'file', key: 'file:' + fileKey(file), ts: toMs(file.created), file }))
  const ts = props.texts
    .map((text, i) => ({ kind: 'text', key: 'text:' + text.id, ts: toMs(text.timestamp), i, text }))
    .sort((a, b) => b.ts - a.ts || a.i - b.i)
  const out = []
  let i = 0
  let j = 0
  while (i < fs.length || j < ts.length) {
    if (j >= ts.length || (i < fs.length && fs[i].ts >= ts[j].ts)) out.push(fs[i++])
    else out.push(ts[j++])
  }
  return out
})
/** 폴더 파일은 경로별 테두리 묶음으로. 폴더 데이터가 없으면 items 그대로 */
const renderItems = computed(() => groupFolderItems(items.value))
/** 이 개수를 넘는 긴 목록은 화면 밖 항목의 그리기를 브라우저에 맡긴다(content-visibility). 항목 DOM·선택·드래그는 그대로다 */
const LONG_LIST_MIN = 30
const hasItems = computed(() => props.files.length > 0 || props.texts.length > 0)
/**
 * 자리 표시는 이 방의 목록을 아직 보여 준 적이 없을 때만 쓴다. 이미 보이는 목록을 다시 읽는 동안에는 카드를 그대로 둔다
 * (카드를 모두 지웠다 새로 만들면 화면이 깜빡이고, 잠긴 파일 카드가 저마다 서버에 다시 물어 요청이 폭증했다)
 */
const shownScope = ref(null)
watch([() => props.isLoading, () => props.scope, hasItems], ([loading, scope, has]) => {
  if (!has) shownScope.value = null
  else if (!loading) shownScope.value = scope
}, { immediate: true })
const showPlaceholder = computed(() => props.isLoading && !(hasItems.value && shownScope.value === props.scope))
/** 로딩 자리 표시 줄 수: 지난번 목록을 기억하면 그만큼(비어 있었으면 0), 모르면 PC는 두 줄. 모바일 첫 방문은 0줄(빈 방 최종 배치와 같게: 목록이 비면 줄이 사라지며 아래가 움직이던 CLS) */
const loadingRows = computed(() => (props.loadingHint ? Math.max(0, Math.min(3, Number(props.loadingHint.rows) || 0)) : (props.mobile ? 0 : 2)))

/** 화면에 그려지는 순서의 통합 키(파일·텍스트 섞임, 폴더 묶음 안 파일 포함): Shift 범위 선택 기준 */
const displayOrder = () => renderItems.value.flatMap((it) => (it.kind === 'folder-frame' ? it.items.map((x) => 'file:' + fileKey(x.file)) : [it.key]))

const { selectedTexts, selectedTextIds, selectedTextCount, selectedTotal, selectableTotal, everythingSelected, toggleTextSelection, toggleSelectEverything, selectedFiles, isPrivate, fileKey, selectableFiles, selectedFilesArray, selectedCount, allFilesSelected, toggleFileSelection, isFrameAllSelected, toggleFrameSelection, toggleSelectAll } = useSelection(props, displayOrder)

const nextEnterDelay = createEnterStagger()

function onCardBeforeEnter(el) {
  el.style.transitionDelay = `${nextEnterDelay()}ms`
}

// 병렬 다운로드
function downloadParallel() {
  if (selectedCount.value > 0) {
    emit('download-parallel', selectedFilesArray.value)
  }
}

// Ctrl+C 키보드 이벤트 핸들러
function handleKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key === 'c') {
    if (isPrivate.value) return
    // 입력란에서의 복사이거나 글자를 선택해 둔 경우는 브라우저 기본 복사에 맡긴다
    if (isEditableTarget(event.target)) return
    if (window.getSelection?.()?.toString()) return
    if (selectedCount.value > 0) {
      emit('copy-selected-to-clipboard', selectedFilesArray.value)
    }
  }
}

// ── 모바일 셸: 선택 모드(상태는 셸과 공유) ──
// 모바일 셸은 상태를 셸과 공유하고, 데스크톱은 이 목록 안에서 자체로 갖는다
const injectedSel = inject(MOBILE_SELECT_KEY, null)
const mSel = injectedSel || { mode: ref(false), barEl: ref(null) }
const selecting = computed(() => !!props.mobile && mSel.mode.value)
let deleteWatch = false
let deleteTimer = null
function enterSelection(file, ev) {
  if (!props.mobile || !mSel) return
  if (!mSel.mode.value) {
    mSel.mode.value = true
  }
  if (file && selectableFiles.value.some((f) => fileKey(f) === fileKey(file)) && (!selectedFiles.value.has(fileKey(file)) || (ev && ev.shiftKey))) toggleFileSelection(file, ev)
}
function enterTextSelection(text) {
  if (!props.mobile) return
  mSel.mode.value = true
  if (!selectedTexts.value.has(text.id)) toggleTextSelection(text)
}
function exitSelection() {
  if (mSel) mSel.mode.value = false
}
watch(selecting, (on) => {
  if (on) return
  selectedFiles.value = new Set()
  selectedTexts.value = new Set()
  deleteWatch = false
  clearTimeout(deleteTimer)
})
// 선택 모드는 오버레이 스택의 맨 아래층(modal 아님): 뒤로 가기·Esc 는 위에 열린 시트를 먼저 닫는다
useEscapeClose(() => selecting.value, exitSelection, { modal: false })
watch(() => props.files.length + props.texts.length, (n, o) => {
  if (!selecting.value) return
  if (n === 0 || (deleteWatch && n < o)) exitSelection()
})
// 체크를 모두 풀어 0개가 되면 선택 모드를 끈다(1개 이상 → 0개로 바뀔 때만: 잠긴 파일로 0개 진입은 유지)
watch(selectedTotal, (n, o) => {
  if (selecting.value && o > 0 && n === 0) exitSelection()
})
function onSelectedDelete() {
  deleteWatch = true
  clearTimeout(deleteTimer)
  deleteTimer = setTimeout(() => { deleteWatch = false }, 30000)
  emit('delete-selected', selectedFilesArray.value, selectedTextIds.value)
}
function onBarSelectAll() {
  if (!selecting.value) mSel.mode.value = true
  toggleSelectEverything()
}
// 모바일 안내 줄: 선택 모드를 한 번이라도 쓰면 다시 안 뜬다
const selectHintDone = useStorage('oap-select-hint-done', false)
watch(selecting, (on) => { if (on && injectedSel) selectHintDone.value = true })
function downloadAll() { if (selectableFiles.value.length) emit('download-parallel', selectableFiles.value) }
function downloadSelectedMobile() { if (selectedCount.value > 0) { emit('download-parallel', selectedFilesArray.value) } }

// 라이프사이클 훅
useEventListener(document, 'keydown', handleKeydown)

onUnmounted(() => {
  if (selecting.value) exitSelection()
  clearTimeout(deleteTimer)
})
</script>

<template>
  <!-- 아래 고정 바가 있으면 진행 요약 줄은 그 바로 위에 붙는다 -->
  <div :style="mobile && !injectedSel && !showPlaceholder && hasItems ? { '--transfer-bottom': '4rem' } : undefined">
    <!-- 다운로드 컨트롤 버튼 (파일이 있고 로딩 중이 아닐 때, mobile 아닌 임베드 모양) -->
    <DownloadControls
      v-if="files.length > 0 && !showPlaceholder && !mobile"
      :selected-count="selectedCount"
      :total-count="selectableFiles.length"
      :all-selected="allFilesSelected"
      :scope="scope"
      :private-mode="isPrivate"
      @download-parallel="downloadParallel"
      @toggle-select-all="toggleSelectAll"
      @delete-selected="$emit('delete-selected', selectedFilesArray)"
      @clear-storage="$emit('clear-storage')"
    />

    <!-- 보내기 패널: 통합 보내기 상자(composer 슬롯). 1:1 상대가 나간 방은 send 슬롯의 안내 -->
    <div data-testid="send-panel">
      <slot name="send" />
      <div v-if="$slots.composer" class="mb-2" data-testid="composer-area"><slot name="composer" /></div>
    </div>

    <!-- 진행 상황: 보내기 영역 바로 아래 inline (업로드·다운로드 공통) -->
    <TransferProgress
      :uploads="uploads"
      @cancel-upload="$emit('cancel-upload', $event)"
      @cancel-all="$emit('cancel-all')"
    />

    <!-- 로딩 중: 실제 목록 줄과 같은 모양·높이의 자리 표시 두 줄 (목록이 뜰 때 화면이 덜 움직인다) -->
    <div v-if="showPlaceholder" class="flex flex-col gap-2 mt-0 sm:mt-4" aria-busy="true" data-testid="list-loading">
      <!-- "모든 텍스트 삭제" 줄 자리 (지난번에 텍스트가 있었을 때) -->
      <div v-if="loadingHint && loadingHint.hasTexts" class="min-h-[44px] -mb-1" aria-hidden="true" data-testid="list-loading-clear"></div>
      <div
        v-for="i in loadingRows"
        :key="i"
        class="file-row flex flex-nowrap items-center gap-1.5 p-2 sm:gap-3 sm:p-3 rounded-none border border-border bg-surface"
        aria-hidden="true"
        data-testid="list-loading-row"
      >
        <div class="w-8 h-8 sm:w-10 sm:h-10 shrink-0 bg-border animate-pulse motion-reduce:animate-none"></div>
        <div class="flex-1 min-w-0 flex flex-col gap-2">
          <div class="h-3 bg-border animate-pulse motion-reduce:animate-none" :class="i === 1 ? 'w-2/5' : 'w-1/4'"></div>
          <div class="h-2.5 w-1/5 bg-border animate-pulse motion-reduce:animate-none"></div>
        </div>
        <div class="h-11 w-11 sm:w-20 shrink-0 bg-border animate-pulse motion-reduce:animate-none"></div>
      </div>
    </div>

    <!-- 한 목록: 파일과 텍스트를 시간순(최신 먼저)으로 (로딩 중이 아닐 때) -->
    <div v-else class="flex flex-col gap-2" :class="{ 'mt-0 sm:mt-4': hasItems || folderTopState === 'pending' || folderTopState === 'scanning' || folderTopState === 'foreign', 'gallery-long': renderItems.length > LONG_LIST_MIN }" data-testid="unified-list">
      <!-- 모바일: 선택 모드면 하단 내비 자리의 선택 바, 아니면 입력줄 바로 위 얇은 줄(셸이 자리를 준다) -->
      <Teleport v-if="mobile && injectedSel && mSel.barEl.value && selecting" :to="mSel.barEl.value">
        <SelectionBar :count="selectedTotal" :download-count="selectedCount" :all-selected="everythingSelected" :total="selectableTotal" :clear-total="files.filter((f) => !f.locked).length" :can-clear-all="!isPrivate" @clear-all="$emit('clear-storage')" @exit="exitSelection" @toggle-all="toggleSelectEverything" @download="downloadSelectedMobile" @delete="onSelectedDelete" />
      </Teleport>
      <!-- 모바일 처음 한 번 안내: 항목이 2개 이상일 때 목록 맨 위. 선택 모드를 쓰거나 ✕ 를 누르면 다시 안 뜬다 -->
      <div v-if="mobile && injectedSel && !selecting && !selectHintDone && files.length + texts.length >= 2" class="sm:hidden flex items-center gap-2 pl-3 border border-primary rounded-none bg-surface text-ink" data-testid="select-hint">
        <p class="flex-1 min-w-0 m-0 py-2 text-xs font-bold leading-snug">{{ $t('mobile.selectHint') }}</p>
        <button type="button" class="shrink-0 w-11 min-h-[44px] inline-flex items-center justify-center bg-transparent text-ink" :aria-label="$t('mobile.selectHintClose')" data-testid="select-hint-close" @click="selectHintDone = true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" class="w-4 h-4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div v-if="texts.length > 0 && !mobile" class="flex justify-end -mb-1">
        <button
          type="button"
          class="min-h-[44px] px-3 text-xs text-text-secondary hover:text-ink inline-flex items-center gap-1.5"
          data-testid="texts-clear-all"
          @click="$emit('clear-all-texts')"
        ><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>{{ t('text.clearAll') }}</button>
      </div>
      <TransitionGroup name="card-land" :move-class="renderItems.length > 100 ? 'card-nomove' : 'card-move'" @before-enter="onCardBeforeEnter">
        <template v-for="item in renderItems">
          <TextItemRow
            v-if="item.kind === 'text'"
            :key="item.key"
            :text="item.text"
            :selectable="!!mobile" :select-mode="selecting" :is-selected="selectedTexts.has(item.text.id)"
            @long-press="enterTextSelection"
            @toggle-selection="toggleTextSelection"
            @remove-text="$emit('remove-text', $event)"
            @cancel-text="$emit('cancel-text', $event)"
            @unlock-text="$emit('unlock-text', $event)"
            @send-as-file="$emit('send-as-file', $event)"
            @copy-text="$emit('copy-text', $event)"
          />
          <FolderFrame
            v-else-if="item.kind === 'folder-frame'"
            :key="item.key"
            :frame="item"
            :all-selected="isFrameAllSelected(item)"
            :mine="!!folderShare && folderShare.isMine(item.folderId)"
            :skipped-dup="folderShare ? (folderShare.skippedDup?.value || 0) : 0"
            @toggle-select="toggleFrameSelection"
          >
            <template #card="{ item: fi }">
              <LockedFileCard
                v-if="fi.file.locked"
                :key="'locked:' + fileKey(fi.file)"
                :file="fi.file"
                :scope="scope"
                :selectable="isPrivate"
                :is-selected="isPrivate && selectedFiles.has(fileKey(fi.file))"
                :mobile="mobile" :select-mode="selecting" @long-press="enterSelection"
                @toggle-selection="(_f, ev) => toggleFileSelection(fi.file, ev)"
                @delete-file="$emit('delete-file', fi.file)"
                @edit-file="(_f, how) => $emit('edit-file', fi.file, how)"
                @convert-pdf="() => $emit('convert-pdf', fi.file)"
                @copy-image="$emit('copy-image', fi.file)"
              />
              <FileCard
                v-else
                :key="fi.key"
                :file="fi.file"
                :is-selected="selectedFiles.has(fileKey(fi.file))"
                :scope="scope"
                :mobile="mobile" :select-mode="selecting" @long-press="(_f, ev) => enterSelection(fi.file, ev)"
                @copy-image="$emit('copy-image', fi.file)"
                @toggle-selection="(_f, ev) => toggleFileSelection(fi.file, ev)"
                @download-file="$emit('download-file', fi.file)"
                @edit-file="(_f, how) => $emit('edit-file', fi.file, how)"
                @convert-pdf="() => $emit('convert-pdf', fi.file)"
                @delete-file="$emit('delete-file', fi.file)"
              />
            </template>
          </FolderFrame>
          <LockedFileCard
            v-else-if="item.file.locked"
            :key="'locked:' + fileKey(item.file)"
            :file="item.file"
            :scope="scope"
            :selectable="isPrivate"
            :is-selected="isPrivate && selectedFiles.has(fileKey(item.file))"
            :mobile="mobile" :select-mode="selecting" @long-press="enterSelection"
            @toggle-selection="(_f, ev) => toggleFileSelection(item.file, ev)"
            @delete-file="$emit('delete-file', item.file)"
            @edit-file="(_f, how) => $emit('edit-file', item.file, how)"
            @convert-pdf="() => $emit('convert-pdf', item.file)"
            @copy-image="$emit('copy-image', item.file)"
          />
          <FileCard
            v-else
            :key="item.key"
            :file="item.file"
            :is-selected="selectedFiles.has(fileKey(item.file))"
            :scope="scope"
            :mobile="mobile" :select-mode="selecting" @long-press="(_f, ev) => enterSelection(item.file, ev)"
            @copy-image="$emit('copy-image', item.file)"
            @toggle-selection="(_f, ev) => toggleFileSelection(item.file, ev)"
            @download-file="$emit('download-file', item.file)"
            @edit-file="(_f, how) => $emit('edit-file', item.file, how)"
            @convert-pdf="() => $emit('convert-pdf', item.file)"
            @delete-file="$emit('delete-file', item.file)"
          />
        </template>
      </TransitionGroup>
    </div>

    <!-- 더 보기 버튼 -->
    <div v-if="hasMore && !isLoading" class="flex justify-center mt-8">
      <button
        @click="$emit('load-more')"
        class="min-h-[44px] px-6 py-3 bg-primary text-white font-medium rounded-none transition-opacity duration-200 hover:opacity-90"
      >
        {{ $t('fileGallery.loadMore') }}
      </button>
    </div>

    <!-- PC: 카드 안쪽 아래에 붙는 아이콘+라벨 바 (선택 모드면 선택 칸으로 바뀐다). 모바일은 위 Teleport 로 셸이 자리를 준다 -->
    <PcBottomBar
      v-if="mobile && !injectedSel && !showPlaceholder && hasItems"
      :selecting="selecting"
      :total="selectableTotal"
      :selected-total="selectedTotal"
      :selectable-total="selectableTotal"
      :download-count="selecting ? selectedCount : selectableFiles.length"
      :all-selected="selecting && everythingSelected"
      :scope="scope"
      :private-mode="isPrivate"
      @select-all="onBarSelectAll"
      @download="selecting ? downloadSelectedMobile() : downloadAll()"
      @delete-selected="onSelectedDelete"
      @clear-all="$emit('clear-storage')"
      @release="exitSelection"
    />

  </div>
</template>

<style scoped>
/* 긴 목록: 스무 번째 항목부터 화면 밖이면 배치·그리기를 건너뛴다. 한 번 그린 항목은 그 높이를 기억한다(auto) */
.gallery-long > :nth-child(n + 21) {
  content-visibility: auto;
  contain-intrinsic-size: auto 76px;
}
/* 새 항목이 맨 위에 들어오면 기존 줄은 transform만으로 미끄러져 내려가고(FLIP, 200ms), 새 줄은 투명도로 나타난다 */
.card-land-enter-active {
  transition: opacity 200ms ease-out, transform 200ms ease-out;
}
.card-land-enter-from {
  opacity: 0;
  transform: translateY(-8px);
}
.card-move {
  transition: transform 200ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .card-land-enter-active, .card-move {
    transition: none;
  }
}
</style>
