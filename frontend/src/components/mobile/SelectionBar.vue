<script setup>
/**
 * 선택 모드 하단 바(하단 내비게이션 자리). 위 줄: "N개 선택" · "✕ 끝내기", 아래: 아이콘 위·글자 아래 4칸(공유/방/설정 내비와 같은 모양)
 * 전체 선택(N/전체) · 받기(N) · 삭제(N) · 모두 삭제(공개 파일 수). 모두 삭제는 내놓지 않는 방(그룹·1:1)에서는 없고 3칸이 된다.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const props = defineProps({
  count: { type: Number, default: 0 },
  /** 받을 수 있는 선택(파일) 수. 텍스트만 골랐으면 0이라 받기가 꺼진다. 없으면 count */
  downloadCount: { type: Number, default: null },
  /** 고를 수 있는 파일 수 */
  total: { type: Number, default: 0 },
  allSelected: { type: Boolean, default: false },
  /** 모두 삭제(모든 파일 삭제)를 내놓는 곳에서만 보인다 */
  canClearAll: { type: Boolean, default: false },
  /** 모두 삭제로 지워지는(공개) 파일 수 */
  clearTotal: { type: Number, default: 0 }
})
const emit = defineEmits(['exit', 'toggle-all', 'download', 'delete', 'clear-all'])
const fmt = (n) => (n > 99 ? '99+' : String(n))
const CELL = 'flex-1 min-w-0 min-h-[56px] touch-manipulation flex flex-col items-center justify-center gap-0.5 rounded-none bg-surface px-1 disabled:opacity-40'
const BADGE = 'absolute left-[13px] -top-[6px] min-w-4 h-4 px-1 text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface'
const dlCount = computed(() => (props.downloadCount ?? props.count))
const allLabel = computed(() => (props.allSelected ? t('mobile.selBarNone') : t('mobile.selBarAll')))
</script>

<template>
  <div class="shrink-0 bg-surface text-ink border-t-2 border-ink pb-[env(safe-area-inset-bottom)]" role="toolbar" :aria-label="t('mobile.selectionBar')" data-testid="selection-bar">
    <div class="flex items-center justify-between gap-2 px-3 min-h-[40px] border-b border-border">
      <span class="min-w-0 truncate text-sm font-extrabold" role="status" data-testid="sel-count">{{ t('mobile.selectedCount', { n: count }) }}</span>
      <button type="button" class="shrink-0 min-h-[40px] px-2 inline-flex items-center gap-1 bg-transparent rounded-none text-sm font-extrabold text-ink" :aria-label="t('mobile.exitSelect')" data-testid="sel-exit" @click="emit('exit')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" class="w-4 h-4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>{{ t('mobile.selBarEnd') }}
      </button>
    </div>
    <div class="flex">
      <button type="button" :class="[CELL, 'text-ink']" :disabled="total === 0" :aria-pressed="allSelected ? 'true' : 'false'" :aria-label="`${allLabel} (${count}/${total})`" data-testid="sel-all" @click="emit('toggle-all')">
        <span class="relative inline-flex">
          <svg v-if="allSelected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /><polyline points="8 12.5 11 15.5 16 9.5" /></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /></svg>
          <span v-if="total > 0" :class="[BADGE, 'bg-ink text-on-ink']" aria-hidden="true" data-testid="sel-all-badge">{{ fmt(count) + '/' + fmt(total) }}</span>
        </span>
        <span class="text-xs font-bold leading-tight whitespace-nowrap">{{ allLabel }}</span>
      </button>
      <button type="button" :class="[CELL, 'text-ink']" :disabled="dlCount === 0" :aria-label="`${t('mobile.selBarGet')} (${dlCount})`" data-testid="sel-download" @click="emit('download')">
        <span class="relative inline-flex">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          <span v-if="dlCount > 0" :class="[BADGE, 'bg-ink text-on-ink']" aria-hidden="true">{{ fmt(dlCount) }}</span>
        </span>
        <span class="text-xs font-bold leading-tight whitespace-nowrap">{{ t('mobile.selBarGet') }}</span>
      </button>
      <button type="button" :class="[CELL, 'text-danger']" :disabled="count === 0" :aria-label="`${t('mobile.selBarDelete')} (${count})`" data-testid="sel-delete" @click="emit('delete')">
        <span class="relative inline-flex">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
          <span v-if="count > 0" :class="[BADGE, 'bg-danger text-on-accent']" aria-hidden="true">{{ fmt(count) }}</span>
        </span>
        <span class="text-xs font-bold leading-tight whitespace-nowrap">{{ t('mobile.selBarDelete') }}</span>
      </button>
      <button v-if="canClearAll" type="button" :class="[CELL, 'text-danger']" :disabled="clearTotal === 0" :aria-label="`${t('file.clearStorage')} (${clearTotal})`" data-testid="sel-clear-all" @click="emit('clear-all')">
        <span class="relative inline-flex">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-6 h-6" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /><path d="m9.5 10.5 5 5" /><path d="m14.5 10.5-5 5" /></svg>
          <span v-if="clearTotal > 0" :class="[BADGE, 'bg-danger text-on-accent']" aria-hidden="true">{{ fmt(clearTotal) }}</span>
        </span>
        <span class="text-xs font-bold leading-tight whitespace-nowrap">{{ t('mobile.selBarClearAll') }}</span>
      </button>
    </div>
  </div>
</template>
