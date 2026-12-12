<script setup>
import { computed, inject, watch } from 'vue'
import { useFolderStore } from '../../stores/folder'
import { useI18n } from 'vue-i18n'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import NewMark from './NewMark.vue'
import { useNewMarks } from '../../composables/items/useNewMarks'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'

const { t } = useI18n()

/** 배지 숫자: 100개부터는 99+ */
const fmt = (n) => (n > 99 ? '99+' : String(n))

const props = defineProps({
  /** 선택 모드 */
  selecting: { type: Boolean, default: false },
  /** 목록 전체 개수 (텍스트+파일) */
  total: { type: Number, default: 0 },
  /** 선택 모드: 고른 개수(텍스트+파일) / 고를 수 있는 전체 */
  selectedTotal: { type: Number, default: 0 },
  selectableTotal: { type: Number, default: 0 },
  /** 받을 수 있는 파일 수: 평소엔 전체, 선택 중엔 고른 파일 */
  downloadCount: { type: Number, default: 0 },
  allSelected: { type: Boolean, default: false },
  scope: { type: String, default: 'ip' },
  /** 방(그룹·1:1): 모두 삭제는 숨긴다 */
  privateMode: { type: Boolean, default: false }
})

const emit = defineEmits(['select-all', 'download', 'delete-selected', 'clear-all', 'release'])

// 자동 저장(PC 전용): 이 방의 파일을 내 폴더에 받고, 열려 있는 동안 새 파일도 자동으로 저장한다
const receiveFolder = inject(RECEIVE_FOLDER_KEY, null) ?? useFolderStore().receiveFolder
const autoOn = computed(() => !!receiveFolder && (!!receiveFolder.usable || receiveFolder.state.value === 'running'))
const autoRunning = computed(() => !!receiveFolder && receiveFolder.state.value === 'running')
const autoSaved = computed(() => receiveFolder?.done.value || 0)
const autoFailed = computed(() => receiveFolder?.failed.value || 0)
const autoDisabled = computed(() => !autoRunning.value && !receiveFolder?.available.value)
const autoTitle = computed(() => {
  if (autoRunning.value) return t('receiveFolder.savingHint', { n: autoSaved.value, m: autoFailed.value })
  if (autoDisabled.value) return props.scope === 'global' ? t('folderShare.reasonGlobal') : ''
  return t('receiveFolder.startHint')
})
const newMarks = useNewMarks()
const showAutoNew = computed(() => autoOn.value && !autoRunning.value && newMarks.isNew('autoSave'))
watch(showAutoNew, (v) => { if (v) newMarks.noteShown('autoSave') }, { immediate: true })
function onAutoSave() {
  if (!receiveFolder) return
  if (autoRunning.value) receiveFolder.stop()
  else if (!autoDisabled.value) {
    newMarks.markSeen('autoSave')
    receiveFolder.start()
  }
}

const cellCount = computed(() => props.selecting ? 4 : 2 + (autoOn.value ? 1 : 0) + (props.privateMode ? 0 : 1))
const COLS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4']
const colsClass = computed(() => (props.selecting ? '' : COLS[cellCount.value - 1]))
const CELL = 'dc-btn flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 text-[var(--color-bar-text)] disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-[var(--color-bar-hover)] transition-colors'
const LABEL = 'dc-label text-sm font-bold leading-tight text-center'
const BADGE = 'dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-[var(--color-bar-bg)]'
</script>
<template>
  <!-- PC 아래 고정 바: 운영 DownloadControls 와 같은 아이콘+라벨 칸. 카드 안쪽 아래에 붙고(sticky) 카드 좌우 끝까지 -->
  <div
    class="sticky z-30 bg-[var(--color-bar-bg)] text-[var(--color-bar-text)] download-controls transition-[margin,bottom,box-shadow] duration-200 motion-reduce:transition-none"
      :class="selecting ? 'bar-selecting bottom-3 mt-6 mb-3 mx-0 flex items-stretch shadow-lg' : ['bottom-0 mt-6 sm:-mx-6 sm:-mb-6 border-t border-[var(--color-bar-line)] grid', colsClass]"
    data-testid="pc-bottom-bar"
    :data-mode="selecting ? 'selecting' : 'normal'"
  >
    <span v-if="selecting" class="shrink-0 px-5 flex items-center text-sm font-extrabold whitespace-nowrap" role="status" data-testid="bar-count">{{ t('mobile.selectedCount', { n: selectedTotal }) }}</span>
    <button type="button" :class="[CELL, selecting ? 'flex-1' : '']" :disabled="total === 0" data-testid="select-all" :aria-pressed="allSelected ? 'true' : 'false'" :title="allSelected ? t('download.deselectAllHint') : t('download.selectAllHint')" @click="emit('select-all')">
      <span class="dc-icon relative inline-flex">
        <svg v-if="allSelected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <polyline points="8 12.5 11 15.5 16 9.5" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <rect x="4" y="4" width="16" height="16" rx="4" />
        </svg>
        <span v-if="(selecting ? selectableTotal : total) > 0" :class="[BADGE, 'bg-[var(--color-bar-badge-bg)] text-[var(--color-bar-badge-text)]']" aria-hidden="true" data-testid="dc-badge">{{ selecting ? fmt(selectedTotal) + '/' + fmt(selectableTotal) : fmt(total) }}</span>
      </span>
      <span :class="LABEL">{{ allSelected ? t('download.deselectAll') : t('download.selectAll') }}</span>
    </button>
    <button type="button" :class="[CELL, selecting ? 'flex-1 bg-primary !text-[#0B1F4D] hover:not-disabled:!bg-primary/90' : '']" :disabled="downloadCount === 0" data-testid="bar-download" :title="t('download.downloadHint')" @click="emit('download')">
      <span class="dc-icon relative inline-flex">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span v-if="selecting && downloadCount > 0" :class="[BADGE, 'bg-[var(--color-bar-badge-bg)] text-[var(--color-bar-badge-text)]']" aria-hidden="true" data-testid="dc-badge">{{ fmt(downloadCount) }}</span>
      </span>
      <span :class="LABEL">{{ selecting ? t('mobile.selBarGet') : t('mobile.barGetAll') }}</span>
    </button>
    <button
      :class="[CELL, 'relative']"
      v-if="autoOn && !selecting"
      :disabled="autoDisabled"
      data-testid="dc-auto-save"
      :title="autoTitle"
      @click="onAutoSave"
    >
      <span class="dc-icon relative inline-flex">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
          <path d="M12 10v6" />
          <path d="m9 13 3 3 3-3" />
        </svg>
        <span v-if="autoRunning && (autoSaved > 0 || autoFailed > 0)" class="dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-[var(--color-bar-bg)]" :class="autoFailed > 0 ? 'bg-[var(--color-bar-danger)] text-[var(--color-bar-danger-on)]' : 'bg-[var(--color-bar-badge-bg)] text-[var(--color-bar-badge-text)]'" aria-hidden="true" data-testid="dc-badge">{{ fmt(autoSaved) }}</span>
        <NewMark v-if="showAutoNew" placement="icon" />
      </span>
      <span v-if="showAutoNew" class="sr-only">{{ t('common.newFeature') }}</span>
      <span :class="LABEL">{{ autoRunning ? t('receiveFolder.saving') : t('receiveFolder.autoSave') }}<span v-if="autoRunning" class="sr-only"> ({{ t('receiveFolder.savingHint', { n: autoSaved, m: autoFailed }) }})</span></span>
    </button>
    <button v-if="selecting" type="button" :class="[CELL, 'flex-1 !text-[var(--color-bar-danger)]']" :disabled="selectedTotal === 0" data-testid="delete-selected" @click="emit('delete-selected')">
      <span class="dc-icon relative inline-flex">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </svg>
        <span v-if="selectedTotal > 0" :class="[BADGE, 'bg-[var(--color-bar-danger)] text-[var(--color-bar-danger-on)]']" aria-hidden="true" data-testid="dc-badge">{{ fmt(selectedTotal) }}</span>
      </span>
      <span :class="LABEL">{{ t('file.deleteSelected') }}</span>
    </button>
    <button v-if="selecting" type="button" :class="[CELL, 'shrink-0 px-5']" data-testid="bar-release" @click="emit('release')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      <span :class="LABEL">{{ t('mobile.barRelease') }}</span>
    </button>
    <button v-if="!selecting && !privateMode" type="button" :class="[CELL, '!text-[var(--color-bar-danger)]']" :disabled="total === 0" data-testid="dc-clear-all" @click="emit('clear-all')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
        <!-- 폴더 X: 이 공간의 파일을 통째로 비운다 (선택 삭제의 휴지통과 구분) -->
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        <path d="m9.5 10.5 5 5" />
        <path d="m14.5 10.5-5 5" />
      </svg>
      <span :class="LABEL">{{ t('mobile.clearAllShort') }}</span>
    </button>
  </div>
</template>
