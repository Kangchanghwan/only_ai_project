<script setup>
/**
 * FolderPendingBox - 폴더 공유 시작 전 "공유 전 확인" 묶음 (목록 맨 위, 점선 테두리).
 * 모달이 아니라 목록 안에서 보여 준다. 최근 파일 3개는 FileCard 를 건드리지 않으려고 같은 높이의 간단한 행으로 그린다.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '../utils/fileUtils'

const props = defineProps({
  /** useFolderShare 의 pending: { name, count, bytes, excluded, excludedNames, overLimit, empty, recent, quotaLeft, quotaExceeded } */
  pending: { type: Object, required: true },
  limit: { type: Number, default: 1000 },
  scanning: { type: Boolean, default: false }
})
const emit = defineEmits(['cancel', 'start'])
const { t } = useI18n()

const canStart = computed(() => !props.scanning && !props.pending.overLimit && !props.pending.empty)
const excludedText = computed(() => {
  const p = props.pending
  if (!p.excluded) return ''
  return t('folderShare.summaryExcluded', { skipped: p.excluded, names: p.excludedNames.join(', ') })
})
</script>

<template>
  <section class="folder-pending relative mt-6 mb-2" data-testid="folder-pending" aria-live="polite">
    <div
      class="absolute -inset-x-1.5 -top-3 -bottom-1.5 border border-dashed border-text-secondary/60 pointer-events-none"
      aria-hidden="true"
      data-testid="folder-pending-border"
    ></div>
    <div class="absolute left-0 right-0 -top-3 -translate-y-1/2 flex items-center min-w-0 z-[1]">
      <span class="min-w-0 truncate bg-background sm:bg-surface px-1.5 text-xs font-bold text-ink" data-testid="folder-pending-title">{{ t('folderShare.pendingTitle', { name: pending.name }) }}</span>
    </div>

    <p v-if="scanning" class="m-0 text-xs text-text-secondary" data-testid="folder-pending-scanning">{{ t('folderShare.scanning') }}</p>
    <div v-else class="flex flex-col gap-2">
      <div
        v-for="r in pending.recent"
        :key="r.relPath"
        class="file-row flex flex-nowrap items-center gap-3 p-2 sm:p-3 rounded-none border border-border bg-surface min-w-0"
        data-testid="folder-pending-row"
      >
        <span class="flex-1 min-w-0 truncate text-sm text-ink" dir="auto">{{ r.name }}</span>
        <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ formatFileSize(r.size) }}</span>
      </div>

      <p class="m-0 text-xs text-text-secondary" data-testid="folder-pending-summary">
        {{ t('folderShare.summary', { count: pending.count, size: formatFileSize(pending.bytes) }) }}{{ excludedText }}
      </p>
      <p v-if="pending.overLimit" class="m-0 text-xs font-semibold text-primary" role="alert" data-testid="folder-pending-toomany">{{ t('folderShare.tooMany', { limit }) }}</p>
      <p v-else-if="pending.empty" class="m-0 text-xs font-semibold text-primary" data-testid="folder-pending-empty">{{ t('folderShare.empty') }}</p>
      <p v-if="pending.quotaExceeded" class="m-0 text-xs font-semibold text-primary" data-testid="folder-pending-quota">{{ t('folderShare.quotaWarn', { left: formatFileSize(pending.quotaLeft) }) }}</p>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          class="min-h-[44px] px-4 rounded-none border border-border bg-surface text-ink text-sm font-bold"
          data-testid="folder-pending-cancel"
          @click="emit('cancel')"
        >{{ t('folderShare.cancel') }}</button>
        <button
          type="button"
          class="min-h-[44px] px-4 rounded-none bg-ink text-on-ink text-sm font-extrabold disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="!canStart"
          data-testid="folder-pending-start"
          @click="emit('start')"
        >{{ t('folderShare.start') }}</button>
      </div>
    </div>
  </section>
</template>
