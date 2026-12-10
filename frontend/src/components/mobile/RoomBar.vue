<script setup>
/** 공유 탭 상단 1행: 공유 아이콘 + 현재 방 이름 + chevron (연결된 기기는 바로 아래 DevicesStrip) */
import { useI18n } from 'vue-i18n'
import NavIcon from './NavIcon.vue'
const { t } = useI18n()
const props = defineProps({
  label: { type: String, default: '' },
  /** 'ip' | 'global' | 'private' */
  kind: { type: String, default: 'ip' },
  /** 나를 뺀 접속 기기 [{identity}] */
  others: { type: Array, default: () => [] },
  /** 내 정체성(맨 앞에 함께 보인다) */
  me: { type: Object, default: null },
  count: { type: Number, default: 1 }
})
const emit = defineEmits(['open', 'help'])
</script>

<template>
  <header class="shrink-0 flex items-center gap-2 px-3 min-h-[52px] border-b border-border bg-surface" data-testid="room-bar">
    <!-- 머리줄 전체가 하나의 탭 대상: 아이콘 + 방 이름(길면 말줄임) + 오른쪽 끝 chevron -->
    <button
      type="button"
      class="flex-1 min-w-0 -ml-3 pl-3 min-h-[52px] flex items-center gap-2 text-left rounded-none bg-transparent"
      :aria-label="t('mobile.switchRoom')"
      aria-haspopup="dialog"
      data-testid="room-bar-switch"
      @click="emit('open')"
    >
      <NavIcon name="share" class="text-ink" data-testid="header-icon" />
      <span class="flex-1 min-w-0 truncate font-extrabold text-ink text-base" data-testid="room-bar-name">{{ label }}</span>
      <svg class="w-5 h-5 shrink-0 text-ink" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="room-bar-chevron"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <button type="button" class="shrink-0 w-11 h-11 -mr-2 rounded-none border border-border bg-transparent text-ink font-bold text-lg flex items-center justify-center" :title="t('app.helpTitle')" :aria-label="t('app.help')" data-testid="room-bar-help" @click="emit('help')">?</button>
    <span class="sr-only" data-testid="room-bar-devices">{{ t('mobile.devicesCount', { count }) }}</span>
  </header>
</template>
