<script setup>
import { isEditableTarget } from '../utils/editable'
import { ref, computed, watch, onMounted, onUnmounted, inject, nextTick } from 'vue'
import FileListHeader from './mobile/FileListHeader.vue'
import SelectionBar from './mobile/SelectionBar.vue'
import { MOBILE_SELECT_KEY } from '../utils/mobileSelectContext'
import { useEscapeClose } from '../composables/useEscapeClose'
import FileCard from './FileCard.vue'
import LockedFileCard from './LockedFileCard.vue'
import TextItemRow from './TextItemRow.vue'
import FolderFrame from './FolderFrame.vue'
import { FOLDER_SHARE_KEY } from '../utils/folderShareContext'
import { groupFolderItems } from '../utils/groupFolderItems'
import { useI18n } from 'vue-i18n'
import TransferProgress from './TransferProgress.vue'
import DownloadControls from './DownloadControls.vue'
import { createEnterStagger } from '../utils/enterStagger'
import { isPrivateScope } from '../composables/useShareScope'

// 폴더 공유 엔진 (App 이 provide. 없으면 폴더 공유 UI 는 전혀 나오지 않는다)
const folderShare = inject(FOLDER_SHARE_KEY, null)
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
const hasItems = computed(() => props.files.length > 0 || props.texts.length > 0)
/** 로딩 자리 표시 줄 수: 지난번 목록을 기억하면 그만큼(비어 있었으면 0), 모르면 두 줄 */
const loadingRows = computed(() => (props.loadingHint ? Math.max(0, Math.min(3, Number(props.loadingHint.rows) || 0)) : 2))

const selectedFiles = ref(new Set())

const nextEnterDelay = createEnterStagger()

function onCardBeforeEnter(el) {
  el.style.transitionDelay = `${nextEnterDelay()}ms`
}

// 같은 파일명이 다른 룸에 동시에 존재할 수 있으므로 roomId+name 복합 키로 선택을 추적한다
// (useFileManager.js의 mergeAndSort와 동일한 dedup 키 규칙).
function fileKey(file) {
  return `${file.roomId}::${file.name}`
}

// 방: 파일이 전부 방 키로 잠겨 있고 방의 모든 기기가 그 키를 가진다.
// 그래서 잠긴 파일도 선택해서 한꺼번에 지우고 받을 수 있다(받기는 이 기기에서 풀어 ZIP으로). QR·복사·비우기는 공개 URL 기준이라 숨긴다
const isPrivate = computed(() => isPrivateScope(props.scope))

// 그 밖의 범위에서 잠긴 파일은 선택(일괄 받기·QR·복사) 대상이 아니다. 비밀번호로 하나씩 푼다
const selectableFiles = computed(() =>
  isPrivate.value ? props.files : props.files.filter(file => !file.locked)
)

// 선택된 파일 배열 (지금 목록에서 선택 가능한 파일만: 지워졌거나 범위가 바뀐 파일의 키는 세지 않는다)
const selectedFilesArray = computed(() => {
  return selectableFiles.value.filter(file => selectedFiles.value.has(fileKey(file)))
})

// 선택된 파일 개수
const selectedCount = computed(() => selectedFilesArray.value.length)

// 목록에서 사라진 파일의 선택은 버린다(같은 이름이 다시 와도 선택된 채로 나타나지 않게)
watch(selectableFiles, (list) => {
  if (selectedFiles.value.size === 0) return
  const alive = new Set(list.map(fileKey))
  let changed = false
  const next = new Set()
  for (const k of selectedFiles.value) {
    if (alive.has(k)) next.add(k)
    else changed = true
  }
  if (changed) selectedFiles.value = next
})

// 범위(탭)를 바꾸면 선택을 비운다
watch(() => props.scope, () => {
  selectedFiles.value = new Set()
})

// 모든 파일이 선택되었는지 확인
const allFilesSelected = computed(() => {
  return selectableFiles.value.length > 0 && selectedCount.value === selectableFiles.value.length
})

// 파일 선택/해제
let anchorKey = null
let lastToggleEvent = null
function toggleFileSelection(file, ev) {
  // 같은 클릭 이벤트가 겹쳐 두 번 처리돼도 한 번만 바꾼다
  if (ev && ev === lastToggleEvent) return
  if (ev) lastToggleEvent = ev
  const key = fileKey(file)
  // Shift+클릭: 마지막으로 누른 파일부터 이 파일까지 범위를 모두 고른다
  if (ev && ev.shiftKey && anchorKey && anchorKey !== key) {
    const keys = selectableFiles.value.map(fileKey)
    const a = keys.indexOf(anchorKey)
    const b = keys.indexOf(key)
    if (a >= 0 && b >= 0) {
      const next = new Set(selectedFiles.value)
      for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(k)
      selectedFiles.value = next
      anchorKey = key
      return
    }
  }
  anchorKey = key
  if (selectedFiles.value.has(key)) {
    selectedFiles.value.delete(key)
  } else {
    selectedFiles.value.add(key)
  }
  // Set은 반응성을 위해 새 객체로 교체
  selectedFiles.value = new Set(selectedFiles.value)
}

// 폴더 테두리 제목: 그 테두리 안 파일 전체를 선택/해제 (기존 선택 Set 재사용)
function frameSelectableKeys(frame) {
  const ok = new Set(selectableFiles.value.map(fileKey))
  return frame.items.map((it) => fileKey(it.file)).filter((k) => ok.has(k))
}
function isFrameAllSelected(frame) {
  const keys = frameSelectableKeys(frame)
  return keys.length > 0 && keys.every((k) => selectedFiles.value.has(k))
}
function toggleFrameSelection(frame) {
  const keys = frameSelectableKeys(frame)
  if (keys.length === 0) return
  const next = new Set(selectedFiles.value)
  if (keys.every((k) => next.has(k))) keys.forEach((k) => next.delete(k))
  else keys.forEach((k) => next.add(k))
  selectedFiles.value = next
}

// 전체 선택/해제
function toggleSelectAll() {
  if (allFilesSelected.value) {
    // 전체 해제
    selectedFiles.value = new Set()
  } else {
    // 전체 선택
    selectedFiles.value = new Set(selectableFiles.value.map(fileKey))
  }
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
let pushedHistory = false
let deleteWatch = false
let deleteTimer = null
function enterSelection(file, ev) {
  if (!props.mobile || !mSel) return
  if (!mSel.mode.value) {
    mSel.mode.value = true
    try { history.pushState(history.state, ''); pushedHistory = true } catch { pushedHistory = false }
  }
  if (file && selectableFiles.value.some((f) => fileKey(f) === fileKey(file)) && (!selectedFiles.value.has(fileKey(file)) || (ev && ev.shiftKey))) toggleFileSelection(file, ev)
}
function exitSelection() {
  if (mSel) mSel.mode.value = false
}
function onPop() {
  if (!selecting.value) return
  pushedHistory = false
  exitSelection()
}
watch(selecting, (on) => {
  if (on) return
  selectedFiles.value = new Set()
  deleteWatch = false
  clearTimeout(deleteTimer)
  if (pushedHistory) { pushedHistory = false; window.removeEventListener('popstate', onPop); history.back(); return }
})
watch(selecting, (on) => { if (on) window.addEventListener('popstate', onPop) }, { immediate: true })
useEscapeClose(() => selecting.value, exitSelection)
watch(() => props.files.length, (n, o) => {
  if (!selecting.value) return
  if (n === 0 || (deleteWatch && n < o)) exitSelection()
})
function onSelectedDelete() {
  deleteWatch = true
  clearTimeout(deleteTimer)
  deleteTimer = setTimeout(() => { deleteWatch = false }, 30000)
  emit('delete-selected', selectedFilesArray.value)
}
function downloadAll() { if (selectableFiles.value.length) emit('download-parallel', selectableFiles.value) }
function downloadSelectedMobile() { if (selectedCount.value > 0) { emit('download-parallel', selectedFilesArray.value) } }

// 라이프사이클 훅
onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('popstate', onPop)
  if (selecting.value) exitSelection()
  clearTimeout(deleteTimer)
})
</script>

<template>
  <div>
    <!-- 다운로드 컨트롤 버튼 (파일이 있고 로딩 중이 아닐 때) -->
    <DownloadControls
      v-if="files.length > 0 && !isLoading && !mobile"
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
    <div v-if="isLoading" class="flex flex-col gap-2 mt-0 sm:mt-4" aria-busy="true" data-testid="list-loading">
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
    <div v-else class="flex flex-col gap-2" :class="{ 'mt-0 sm:mt-4': hasItems || folderTopState === 'pending' || folderTopState === 'scanning' || folderTopState === 'foreign' }" data-testid="unified-list">
      <Teleport v-if="mobile && injectedSel && mSel.barEl.value && selecting" :to="mSel.barEl.value">
        <SelectionBar :count="selectedCount" :all-selected="allFilesSelected" :total="selectableFiles.length" :clear-total="files.filter((f) => !f.locked).length" :can-clear-all="!isPrivate" @clear-all="$emit('clear-storage')" @exit="exitSelection" @toggle-all="toggleSelectAll" @download="downloadSelectedMobile" @delete="onSelectedDelete" />
      </Teleport>
      <SelectionBar v-if="mobile && !injectedSel && selecting && files.length > 0" :count="selectedCount" :all-selected="allFilesSelected" :total="selectableFiles.length" :clear-total="files.filter((f) => !f.locked).length" :can-clear-all="!isPrivate" @clear-all="$emit('clear-storage')" @exit="exitSelection" @toggle-all="toggleSelectAll" @download="downloadSelectedMobile" @delete="onSelectedDelete" />
      <FileListHeader
        v-if="mobile && (files.length > 0 || texts.length > 0) && (injectedSel || !selecting)"
        :count="files.length"
        :text-count="texts.length"
        :selecting="selecting"
        :can-clear-all="!isPrivate"
        :private-mode="isPrivate"
        :scope="scope"
        @toggle-select="selecting ? exitSelection() : enterSelection()"
        @download-all="downloadAll"
        @clear-all="$emit('clear-storage')"
        @clear-texts="$emit('clear-all-texts')"
      />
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
            :share-state="folderShare ? folderTopState : ''"
            :skipped-dup="folderShare ? (folderShare.skippedDup?.value || 0) : 0"
            @toggle-select="toggleFrameSelection"
          >
            <template #card="{ item: fi }">
              <LockedFileCard
                v-if="fi.file.locked"
                :key="'locked:' + fileKey(fi.file)"
                :file="fi.file"
                :scope="scope"
                :selectable="isPrivate && (!mobile || selecting)"
                :is-selected="isPrivate && selectedFiles.has(fileKey(fi.file))"
                :mobile="mobile" :select-mode="selecting" @long-press="enterSelection"
                @toggle-selection="(_f, ev) => toggleFileSelection(fi.file, ev)"
                @delete-file="$emit('delete-file', fi.file)"
                @edit-file="(_f, how) => $emit('edit-file', fi.file, how)"
              />
              <FileCard
                v-else
                :key="fi.key"
                :file="fi.file"
                :is-selected="selectedFiles.has(fileKey(fi.file))"
                :scope="scope"
                :mobile="mobile" :select-mode="selecting" @long-press="(_f, ev) => enterSelection(fi.file, ev)"
                @copy-image="$emit('copy-image', fi.file.url)"
                @toggle-selection="(_f, ev) => toggleFileSelection(fi.file, ev)"
                @download-file="$emit('download-file', fi.file)"
                @edit-file="(_f, how) => $emit('edit-file', fi.file, how)"
                @delete-file="$emit('delete-file', fi.file)"
              />
            </template>
          </FolderFrame>
          <LockedFileCard
            v-else-if="item.file.locked"
            :key="'locked:' + fileKey(item.file)"
            :file="item.file"
            :scope="scope"
            :selectable="isPrivate && (!mobile || selecting)"
            :is-selected="isPrivate && selectedFiles.has(fileKey(item.file))"
            :mobile="mobile" :select-mode="selecting" @long-press="enterSelection"
            @toggle-selection="(_f, ev) => toggleFileSelection(item.file, ev)"
            @delete-file="$emit('delete-file', item.file)"
            @edit-file="(_f, how) => $emit('edit-file', item.file, how)"
          />
          <FileCard
            v-else
            :key="item.key"
            :file="item.file"
            :is-selected="selectedFiles.has(fileKey(item.file))"
            :scope="scope"
            :mobile="mobile" :select-mode="selecting" @long-press="(_f, ev) => enterSelection(item.file, ev)"
            @copy-image="$emit('copy-image', item.file.url)"
            @toggle-selection="(_f, ev) => toggleFileSelection(item.file, ev)"
            @download-file="$emit('download-file', item.file)"
            @edit-file="(_f, how) => $emit('edit-file', item.file, how)"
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

  </div>
</template>

<style scoped>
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
