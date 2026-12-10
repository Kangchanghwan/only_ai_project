<script setup>
/**
 * 모바일 공유 탭의 빈 방 화면: 제목·안내 아래에 데스크톱과 같은 입력 카드(TextShareBox)를 default 슬롯으로 받는다.
 * 소개·FAQ는 설정 > 사용법의 도움말 창 안에 DOM으로 남아 있다.
 */
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
</script>

<template>
  <div class="flex-1 flex flex-col min-h-0" data-testid="mobile-empty">
    <div class="flex-1 flex flex-col justify-start gap-3 pt-4 pb-4 min-w-0">
      <div class="text-center">
        <p class="m-0 text-lg font-extrabold text-ink">{{ t('mobile.sendTitle') }}</p>
        <p class="m-0 mt-1 text-sm text-text-secondary">{{ t('mobile.sendHint') }}</p>
      </div>
      <slot />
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
