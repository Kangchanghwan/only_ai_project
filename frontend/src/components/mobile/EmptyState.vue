<script setup>
/** 모바일 공유 탭의 빈 화면: 서비스 소개 대신 짧은 안내와 두 버튼 (소개·FAQ는 설정 > 사용법의 도움말 창 안에 DOM으로 남아 있다) */
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const emit = defineEmits(['paste', 'add-files'])
</script>

<template>
  <div class="flex flex-col items-center justify-center text-center gap-2 px-6 py-12" data-testid="mobile-empty">
    <p class="m-0 text-lg font-extrabold text-ink">{{ t('mobile.emptyTitle') }}</p>
    <p class="m-0 text-sm text-text-secondary">{{ t('mobile.emptyHint') }}</p>
    <div class="mt-4 flex w-full max-w-[20rem] gap-2">
      <button type="button" class="flex-1 min-h-[48px] rounded-none border-2 border-ink bg-transparent text-ink font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="empty-paste" @click="emit('paste')">
        <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>{{ t('clipboard.pasteTitle') }}
      </button>
      <button type="button" class="flex-1 min-h-[48px] rounded-none bg-primary text-on-accent font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="empty-add-files" @click="emit('add-files')">
        <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>{{ t('mobile.addFiles') }}
      </button>
    </div>
  </div>
</template>
