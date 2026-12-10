<script setup>
/** 공유 탭 상단 1행: 공유 아이콘 + 현재 방 이름 ▾ (연결된 기기는 바로 아래 DevicesStrip) */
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
const emit = defineEmits(['open'])
</script>

<template>
  <header class="shrink-0 flex items-center gap-2 px-3 min-h-[52px] border-b border-border bg-surface" data-testid="room-bar">
    <NavIcon name="share" class="text-ink" data-testid="header-icon" />
    <button
      type="button"
      class="flex-1 min-w-0 min-h-[44px] flex items-center gap-2 text-left rounded-none bg-transparent"
      :aria-label="t('mobile.switchRoom')"
      aria-haspopup="dialog"
      data-testid="room-bar-switch"
      @click="emit('open')"
    >
      <span class="truncate font-extrabold text-ink text-base">{{ label }}</span>
      <span class="text-ink text-xs shrink-0" aria-hidden="true">▾</span>
    </button>
    <span class="sr-only" data-testid="room-bar-devices">{{ t('mobile.devicesCount', { count }) }}</span>
  </header>
</template>
