<script setup>
/**
 * 모바일 공유 탭의 빈 방 화면: 하단 Composer 대신 가운데에 큰 입력과 버튼들을 둔다.
 * 입력(draft)은 Composer와 v-model로 공유한다. 소개·FAQ는 설정 > 사용법의 도움말 창 안에 DOM으로 남아 있다.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import LockRow from './LockRow.vue'
import { useSendDraft } from './useSendDraft'

const { t } = useI18n()
const props = defineProps({
  modelValue: { type: String, default: '' },
  scope: { type: String, default: 'ip' },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'paste', 'add-files', 'share-text'])
const draft = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })
const { sending, submit } = useSendDraft({ draft, isDisabled: () => props.disabled, send: (p) => emit('share-text', p) })
function onKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit() }
}
</script>

<template>
  <div class="flex-1 flex flex-col min-h-0" data-testid="mobile-empty">
    <div class="flex-1 flex flex-col justify-center gap-3 py-4">
      <div class="text-center">
        <p class="m-0 text-lg font-extrabold text-ink">{{ t('mobile.sendTitle') }}</p>
        <p class="m-0 mt-1 text-sm text-text-secondary">{{ t('mobile.sendHint') }}</p>
      </div>
      <textarea
        v-model="draft"
        class="block w-full min-h-[84px] resize-none rounded-none border-2 border-ink bg-surface text-text-primary text-base px-3 py-2 leading-6 outline-none placeholder:text-text-secondary"
        :placeholder="t('mobile.placeholder')"
        :aria-label="t('mobile.composerLabel')"
        :disabled="disabled"
        data-testid="empty-input"
        @keydown="onKeydown"
      ></textarea>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="min-h-[48px] rounded-none border-2 border-ink bg-transparent text-ink font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="empty-paste" @click="emit('paste')">
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>{{ t('clipboard.pasteTitle') }}
        </button>
        <button type="button" class="min-h-[48px] rounded-none bg-primary text-on-accent font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="empty-add-files" @click="emit('add-files')">
          <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg><span class="truncate">{{ t('mobile.addFilesPhotos') }}</span>
        </button>
      </div>
      <button type="button" class="w-full min-h-[48px] rounded-none bg-ink text-on-ink font-extrabold text-sm disabled:opacity-50" :disabled="disabled || !draft.trim() || sending" data-testid="empty-share" @mousedown.prevent @click="submit">{{ t('file.share') }}</button>
      <LockRow :scope="scope" variant="button" prefix="empty" />
    </div>
    <div class="shrink-0 flex items-center gap-3 border-t border-border pt-3 pb-1" data-testid="brand-row">
      <img src="/favicon.svg" alt="" class="w-8 h-8 shrink-0" width="32" height="32" />
      <div class="min-w-0">
        <p class="m-0 text-sm font-extrabold text-ink">{{ t('app.title') }}</p>
        <p class="m-0 text-xs text-text-secondary">{{ t('mobile.brandTagline') }}</p>
      </div>
    </div>
  </div>
</template>
