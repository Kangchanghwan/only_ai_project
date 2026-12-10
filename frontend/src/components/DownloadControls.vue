<script setup>
import { computed, inject, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useScopeAccent } from '../composables/useScopeAccent'
import NewMark from './NewMark.vue'
import { useNewMarks } from '../composables/useNewMarks'
import { RECEIVE_FOLDER_KEY } from '../utils/receiveFolderContext'
import { useEscapeClose } from '../composables/useEscapeClose'

const { t } = useI18n()

/** 배지 숫자: 100개부터는 99+ */
const fmt = (n) => (n > 99 ? '99+' : String(n))

const props = defineProps({
  selectedCount: {
    type: Number,
    default: 0
  },
  totalCount: {
    type: Number,
    default: 0
  },
  allSelected: {
    type: Boolean,
    default: false
  },
  scope: {
    type: String,
    default: 'ip'
  },
  /** 방: 모두 선택·받기·선택 삭제만 보인다 (받기는 이 기기에서 풀어 ZIP으로. QR·비우기는 공개 URL 기준이라 잠긴 파일에 쓸 수 없다) */
  privateMode: {
    type: Boolean,
    default: false
  },
  /** 모바일 셸 전용: 자동 저장·모든 파일 삭제 버튼을 빼고 오른쪽 끝 ⋯ 메뉴(시트)로 모은다 */
  mobile: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['download-parallel', 'toggle-select-all', 'delete-selected', 'clear-storage'])

const { text: accentText } = useScopeAccent(() => props.scope)

// 자동 저장(PC 전용): 이 방의 파일을 내 폴더에 받고, 열려 있는 동안 새 파일도 자동으로 저장한다
const receiveFolder = inject(RECEIVE_FOLDER_KEY, null)
const autoOn = computed(() => !props.mobile && !!receiveFolder && (!!receiveFolder.usable || receiveFolder.state.value === 'running'))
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

// 버튼 개수만큼 열을 나눈다 (Tailwind 가 읽도록 클래스는 통째로 적는다)
const COLS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5']
const colsClass = computed(() => {
  const n = 1 + (props.selectedCount > 0 ? 2 : 0) + (autoOn.value ? 1 : 0) + (props.mobile ? (props.privateMode ? 0 : 1) : (props.privateMode ? 0 : 1))
  return COLS[n - 1]
})

// 모바일 ⋯ 메뉴 시트
const moreOpen = ref(false)
useEscapeClose(() => moreOpen.value, () => { moreOpen.value = false })
function onClearFromMenu() {
  moreOpen.value = false
  emit('clear-storage')
}
</script>

<template>
  <div class="fixed left-1/2 -translate-x-1/2 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 w-[calc(100%-2rem)] max-w-[28rem] bg-surface border-2 border-ink rounded-none overflow-hidden download-controls grid" :class="colsClass" data-testid="download-controls">
    <button
      class="dc-btn flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 disabled:text-text-secondary disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-black/5 transition-colors text-ink"
      :disabled="totalCount === 0"
      data-testid="select-all"
      :aria-pressed="allSelected ? 'true' : 'false'"
      @click="$emit('toggle-select-all')"
      :title="allSelected ? t('download.deselectAllHint') : t('download.selectAllHint')"
    >
      <span class="dc-icon relative inline-flex">
        <svg v-if="allSelected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <polyline points="8 12.5 11 15.5 16 9.5" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <rect x="4" y="4" width="16" height="16" rx="4" />
        </svg>
        <span v-if="totalCount > 0" class="dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 bg-ink text-on-ink text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="dc-badge">{{ fmt(selectedCount) + '/' + fmt(totalCount) }}</span>
      </span>
      <span class="dc-label text-[11px] leading-tight text-center">
        {{ allSelected ? t('download.deselectAll') : t('download.selectAll') }}<span class="sr-only"> ({{ selectedCount }}/{{ totalCount }})</span>
      </span>
    </button>
    <button
      class="dc-btn flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 disabled:text-text-secondary disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-black/5 transition-colors text-ink"
      v-if="selectedCount > 0"
      :disabled="selectedCount === 0"
      @click="$emit('download-parallel')"
      :title="t('download.downloadHint')"
    >
      <span class="dc-icon relative inline-flex">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span v-if="selectedCount > 0" class="dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 bg-ink text-on-ink text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="dc-badge">{{ fmt(selectedCount) }}</span>
      </span>
      <span class="dc-label text-[11px] leading-tight text-center">{{ t('download.downloadSelected') }}<span class="sr-only"> ({{ selectedCount }})</span></span>
    </button>
    <button
      class="dc-btn relative flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 disabled:text-text-secondary disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-black/5 transition-colors text-ink"
      v-if="autoOn"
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
        <span v-if="autoRunning && (autoSaved > 0 || autoFailed > 0)" class="dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface" :class="autoFailed > 0 ? 'bg-danger text-on-accent' : 'bg-ink text-on-ink'" aria-hidden="true" data-testid="dc-badge">{{ fmt(autoSaved) }}</span>
        <NewMark v-if="showAutoNew" placement="icon" />
      </span>
      <span v-if="showAutoNew" class="sr-only">{{ t('common.newFeature') }}</span>
      <span class="dc-label text-[11px] leading-tight text-center">{{ autoRunning ? t('receiveFolder.saving') : t('receiveFolder.autoSave') }}<span v-if="autoRunning" class="sr-only"> ({{ t('receiveFolder.savingHint', { n: autoSaved, m: autoFailed }) }})</span></span>
    </button>
    <button
      class="dc-btn flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 text-danger disabled:text-text-secondary disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-black/5 transition-colors"
      v-if="selectedCount > 0"
      :disabled="selectedCount === 0"
      data-testid="delete-selected"
      @click="$emit('delete-selected')"
    >
      <span class="dc-icon relative inline-flex">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </svg>
        <span v-if="selectedCount > 0" class="dc-badge absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 bg-danger text-on-accent text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="dc-badge">{{ fmt(selectedCount) }}</span>
      </span>
      <span class="dc-label text-[11px] leading-tight text-center">{{ t('file.deleteSelected') }}<span class="sr-only"> ({{ selectedCount }})</span></span>
    </button>
    <button
      class="dc-btn flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 text-text-secondary disabled:opacity-40 disabled:cursor-not-allowed hover:not-disabled:bg-black/5 transition-colors"
      v-if="!privateMode && !mobile"
      :disabled="totalCount === 0"
      @click="$emit('clear-storage')"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
        <!-- 폴더 X: 이 공간의 파일을 통째로 비운다 (선택 삭제의 휴지통과 구분) -->
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        <path d="m9.5 10.5 5 5" />
        <path d="m14.5 10.5-5 5" />
      </svg>
      <span class="dc-label text-[11px] leading-tight text-center">{{ t('file.clearStorage') }}</span>
    </button>
    <button
      v-if="mobile && !privateMode"
      type="button"
      class="dc-btn flex flex-col items-center justify-center py-2.5 px-1 text-ink hover:not-disabled:bg-black/5 transition-colors"
      :aria-label="t('mobile.fileMenuMore')"
      aria-haspopup="dialog"
      data-testid="dc-more"
      @click="moreOpen = true"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
    </button>
    <Teleport v-if="mobile" to="body">
      <div v-if="moreOpen" class="fixed inset-0 z-[55] flex flex-col justify-end bg-black/40" data-testid="dc-more-sheet" @click.self="moreOpen = false">
        <div class="mx-auto w-full max-w-[28rem] bg-surface rounded-t-2xl pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" :aria-label="t('mobile.fileMenuMore')">
          <button type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-danger font-bold text-base text-left disabled:opacity-40" :disabled="totalCount === 0" data-testid="dc-clear-all" @click="onClearFromMenu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
            {{ t('file.clearStorage') }}
          </button>
          <button type="button" class="w-full min-h-[52px] px-4 border-t border-border bg-transparent rounded-none text-ink font-bold text-base" data-testid="dc-more-close" @click="moreOpen = false">{{ t('mobile.confirmCancel') }}</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
/* 좁은 폭(<768px): 버튼 단위로 줄바꿈하고 라벨은 한 줄 유지 (단어 중간 끊김 방지) */
@media (max-width: 767.98px) {
  .dc-btn {
    flex: 1 1 auto;
    min-height: 44px;
    padding-left: 0.5rem;
    padding-right: 0.5rem;
  }
  .dc-label {
    white-space: nowrap;
    word-break: keep-all;
  }
}
</style>
