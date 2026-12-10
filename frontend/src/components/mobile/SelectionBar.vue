<script setup>
/** 선택 모드 하단 바(하단 내비게이션 자리): ✕ · N개 선택 · 전체 선택/해제 · 다운로드 · 삭제 */
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps({
  count: { type: Number, default: 0 },
  allSelected: { type: Boolean, default: false },
  /** 모두 삭제(모든 파일 삭제)를 내놓는 곳에서만 보인다 */
  canClearAll: { type: Boolean, default: false }
})
const emit = defineEmits(['exit', 'toggle-all', 'download', 'delete', 'clear-all'])
const IC = 'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-none bg-transparent text-ink disabled:opacity-40'
</script>

<template>
  <div class="shrink-0 flex items-center gap-1 px-2 min-h-[52px] bg-surface text-ink border-t-2 border-ink pb-[env(safe-area-inset-bottom)]" role="toolbar" :aria-label="t('mobile.selectionBar')" data-testid="selection-bar">
    <button type="button" :class="IC" :aria-label="t('mobile.exitSelect')" data-testid="sel-exit" @click="emit('exit')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" class="w-5 h-5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <span class="flex-1 min-w-0 truncate text-base font-extrabold" role="status" data-testid="sel-count">{{ t('mobile.selectedCount', { n: count }) }}</span>
    <button type="button" :class="[IC, 'px-1 text-xs font-extrabold whitespace-nowrap']" :aria-label="allSelected ? t('mobile.deselectAll') : t('mobile.selectAll')" data-testid="sel-all" @click="emit('toggle-all')">{{ allSelected ? t('mobile.deselectAll') : t('mobile.selectAll') }}</button>
    <button type="button" :class="IC" :disabled="count === 0" :aria-label="t('mobile.downloadSelected')" data-testid="sel-download" @click="emit('download')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
    </button>
    <button v-if="canClearAll" type="button" :class="[IC, 'px-1 text-xs font-extrabold whitespace-nowrap text-danger']" :aria-label="t('file.clearStorage')" data-testid="sel-clear-all" @click="emit('clear-all')">{{ t('mobile.clearAllShort') }}</button>
    <button type="button" :class="IC" :disabled="count === 0" :aria-label="t('mobile.deleteSelected')" data-testid="sel-delete" @click="emit('delete')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
    </button>
  </div>
</template>
