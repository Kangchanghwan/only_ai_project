<script setup>
/** 파일 목록 머리줄: 왼쪽 "파일 N개", 오른쪽 [선택/완료] [⋯](→ 모두 다운로드 / 모든 파일 삭제 시트) */
import { ref, computed, inject } from 'vue'
import { useFolderStore } from '../../stores/folder'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'
import { useI18n } from 'vue-i18n'
import { useEscapeClose } from '../../composables/ui/useEscapeClose'
const { t } = useI18n()
const props = defineProps({
  count: { type: Number, default: 0 },
  /** 같은 방의 텍스트 수. 있으면 머리줄에 함께 세고, ⋯ 시트에 "모든 텍스트 삭제"가 생긴다 */
  textCount: { type: Number, default: 0 },
  selecting: { type: Boolean, default: false },
  canDownloadAll: { type: Boolean, default: true },
  canClearAll: { type: Boolean, default: true },
  privateMode: { type: Boolean, default: false },
  scope: { type: String, default: 'ip' }
})
const emit = defineEmits(['toggle-select', 'download-all', 'clear-all', 'clear-texts'])
const label = computed(() => {
  if (props.textCount > 0 && props.count > 0) return t('mobile.listCount', { m: props.textCount, n: props.count })
  if (props.textCount > 0) return t('mobile.textsCount', { n: props.textCount })
  return t('mobile.filesCount', { n: props.count })
})
const open = ref(false)
// 자동 저장(PC 전용, 기존 동작·상태 그대로)
const rf = inject(RECEIVE_FOLDER_KEY, null) ?? useFolderStore().receiveFolder
const autoRunning = computed(() => !!rf && rf.state.value === 'running')
const autoOn = computed(() => !!rf && !props.privateMode)
const autoDisabled = computed(() => !autoRunning.value && !rf?.available.value)
const autoReason = computed(() => {
  if (!autoDisabled.value) return ''
  if (!rf.usable) return t('receiveFolder.unsupported')
  return props.scope === 'global' ? t('folderShare.reasonGlobal') : ''
})
function onAuto() {
  open.value = false
  if (autoRunning.value) rf.stop()
  else if (!autoDisabled.value) rf.start()
}
useEscapeClose(() => open.value, () => { open.value = false })
function pick(ev) { open.value = false; emit(ev) }
</script>

<template>
  <div class="flex items-center gap-1 -mb-1" data-testid="file-list-header">
    <span class="flex-1 min-w-0 text-sm font-extrabold text-ink" data-testid="file-count">{{ label }}</span>
    <button v-if="count > 0" type="button" class="min-h-[44px] min-w-[44px] px-3 rounded-none bg-transparent text-sm font-extrabold text-ink" data-testid="file-select-toggle" @click="emit('toggle-select')">{{ selecting ? t('mobile.done') : t('mobile.select') }}</button>
    <button type="button" class="min-h-[44px] min-w-[44px] px-2 rounded-none bg-transparent text-ink inline-flex items-center justify-center" :aria-label="t('mobile.fileMenuMore')" aria-haspopup="dialog" data-testid="file-more" @click="open = true">
      <svg viewBox="0 0 24 24" fill="currentColor" class="w-6 h-6" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
    </button>
    <span class="relative">
      <template v-if="true">
        <Transition name="sheet-bd">
        <div v-if="open" class="fixed inset-0 z-[54] bg-black/40 sm:bg-transparent" data-testid="file-more-backdrop" @click="open = false"></div>
        </Transition>
        <Transition name="sheet-panel">
        <div v-if="open" class="fixed inset-x-0 bottom-0 z-[55] mx-auto w-full max-w-[28rem] bg-surface rounded-t-2xl pb-[env(safe-area-inset-bottom)] sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-1 sm:w-64 sm:max-w-none sm:rounded-none sm:border-2 sm:border-ink sm:pb-0" role="dialog" :aria-label="t('mobile.fileMenuMore')" data-testid="file-more-sheet">
          <button v-if="canDownloadAll && count > 0" type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-ink font-bold text-base text-left" data-testid="file-download-all" @click="pick('download-all')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
            {{ t('mobile.downloadAll') }}
          </button>
          <button v-if="autoOn" type="button" class="hidden sm:flex w-full min-h-[52px] px-4 items-center gap-3 bg-transparent rounded-none text-ink font-bold text-base text-left disabled:opacity-40" :disabled="autoDisabled" data-testid="file-auto-save" @click="onAuto">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /><path d="M12 10v6" /><path d="m9 13 3 3 3-3" /></svg>
            {{ autoRunning ? t('receiveFolder.saving') : t('receiveFolder.autoSave') }}
          </button>
          <p v-if="autoOn && autoReason" class="hidden sm:block m-0 px-4 pb-2 text-xs text-text-secondary" data-testid="file-auto-save-reason">{{ autoReason }}</p>
          <button v-if="canClearAll && count > 0" type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-danger font-bold text-base text-left" data-testid="dc-clear-all" @click="pick('clear-all')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>
            {{ t('file.clearStorage') }}
          </button>
          <button v-if="textCount > 0" type="button" class="w-full min-h-[52px] px-4 flex items-center gap-3 bg-transparent rounded-none text-danger font-bold text-base text-left" data-testid="texts-clear-all" @click="pick('clear-texts')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            {{ t('text.clearAll') }}
          </button>
          <button type="button" class="sm:hidden w-full min-h-[52px] px-4 border-t border-border bg-transparent rounded-none text-ink font-bold text-base" data-testid="file-more-close" @click="open = false">{{ t('mobile.confirmCancel') }}</button>
        </div>
        </Transition>
      </template>
    </span>
  </div>
</template>
