<script setup>
/** 공유 탭 2행: 다른 기기 세로 카드(가로 스크롤) + 맨 끝 "기기 연결" 카드(항상 마지막, 혼자면 이것만) */
import { useI18n } from 'vue-i18n'
import DeviceMiniCard from './DeviceMiniCard.vue'
const { t } = useI18n()
defineProps({ devices: { type: Array, default: () => [] }, pairable: { type: Boolean, default: true } })
const emit = defineEmits(['connect'])
</script>

<template>
  <div class="shrink-0 border-b border-border bg-surface" data-testid="devices-strip">
    <div class="flex items-stretch gap-2 overflow-x-auto px-3 py-2 no-scrollbar" style="scrollbar-width: none" data-testid="devices-chips">
      <DeviceMiniCard v-for="d in devices" :key="d.socketId || d.browser" :device="d" :pairable="pairable" />
      <button
        type="button"
        class="shrink-0 w-[84px] min-h-[96px] flex flex-col items-center justify-center gap-1 rounded-none border-2 border-ink bg-surface text-ink"
        data-testid="devices-connect"
        @click="emit('connect')"
      >
        <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        <span class="text-xs font-extrabold px-1 leading-tight text-center">{{ t('mobile.connectDevice') }}</span>
      </button>
    </div>
  </div>
</template>
<style scoped>
.no-scrollbar::-webkit-scrollbar { display: none; }
</style>
