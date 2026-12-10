<script setup>
/** 파일 목록 머리줄: 왼쪽 "파일 N개", 오른쪽 [선택/완료] [⋯](→ 모두 다운로드 / 모든 파일 삭제 시트) */
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEscapeClose } from '../../composables/useEscapeClose'
const { t } = useI18n()
const props = defineProps({
  count: { type: Number, default: 0 },
  selecting: { type: Boolean, default: false },
  canDownloadAll: { type: Boolean, default: true },
  canClearAll: { type: Boolean, default: true }
})
const emit = defineEmits(['toggle-select', 'download-all', 'clear-all'])
const open = ref(false)
useEscapeClose(() => open.value, () => { open.value = false })
function pick(ev) { open.value = false; emit(ev) }
</script>

<template>
  <div class="flex items-center gap-1 -mb-1" data-testid="file-list-header">
    <span class="flex-1 min-w-0 text-sm font-extrabold text-ink" data-testid="file-count">{{ t('mobile.filesCount', { n: count }) }}</span>
    <button type="button" class="min-h-[44px] min-w-[44px] px-3 rounded-none bg-transparent text-sm font-extrabold text-ink" data-testid="file-select-toggle" @click="emit('toggle-select')">{{ selecting ? t('mobile.done') : t('mobile.select') }}</button>
    <button type="button" class="min-h-[44px] min-w-[44px] px-2 rounded-none bg-transparent text-ink inline-flex items-center justify-center" :aria-label="t('mobile.fileMenuMore')" aria-haspopup="dialog" data-testid="file-more" @click="open = true">
      <svg viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
    </button>
    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-[55] flex flex-col justify-end bg-black/40" data-testid="file-more-sheet" @click.self="open = false">
        <div class="mx-auto w-full max-w-[28rem] bg-surface rounded-t-2xl pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" :aria-label="t('mobile.fileMenuMore')">
          <button v-if="canDownloadAll" type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-ink font-bold text-base text-left" data-testid="file-download-all" @click="pick('download-all')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
            {{ t('mobile.downloadAll') }}
          </button>
          <button v-if="canClearAll" type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-danger font-bold text-base text-left" data-testid="dc-clear-all" @click="pick('clear-all')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
            {{ t('file.clearStorage') }}
          </button>
          <button type="button" class="w-full min-h-[52px] px-4 border-t border-border bg-transparent rounded-none text-ink font-bold text-base" data-testid="file-more-close" @click="open = false">{{ t('mobile.confirmCancel') }}</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>
