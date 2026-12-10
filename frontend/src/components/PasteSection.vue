<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

defineProps({
  scope: { type: String, default: 'ip' },
  /** 모바일 셸 전용: (Ctrl+V…) 단축키 안내를 뺀다 */
  hideKeyHints: { type: Boolean, default: false }
})
const emit = defineEmits(['paste-content'])
</script>

<template>
  <!-- 붙여넣기는 secondary: 압축된 한 줄 -->
  <div class="flex items-center min-w-0" data-testid="paste-row">
    <p class="sr-only">{{ t('clipboard.pasteDescription') }}<template v-if="!hideKeyHints"> {{ t('file.uploadPasteHint') }}</template></p>
    <button
      type="button"
      :title="hideKeyHints ? t('clipboard.pasteDescription') : `${t('clipboard.pasteDescription')} ${t('file.uploadPasteHint')}`"
      :aria-label="t('clipboard.pasteTitle')"
      class="min-h-[44px] min-w-[44px] justify-center px-2.5 sm:px-4 whitespace-nowrap rounded-none border-2 border-ink bg-transparent text-sm font-bold text-ink hover:bg-tint inline-flex items-center gap-2"
      data-testid="paste-button"
      @click="emit('paste-content')"
    >
      <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg><span class="hidden sm:inline">{{ t('clipboard.pasteTitle') }}</span>
    </button>
  </div>
</template>
