<script setup>
/** 연결된 기기 창(아래에서 올라오는 시트): 내 기기 첫 줄 + 모든 기기 세로 목록 + 마지막 "기기 연결" */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceListRow from './DeviceListRow.vue'
import { useEscapeClose } from '../../composables/useEscapeClose'
const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  me: { type: Object, default: null },
  pairable: { type: Boolean, default: true }
})
const emit = defineEmits(['close', 'connect'])
const total = computed(() => props.devices.length + (props.me ? 1 : 0))
useEscapeClose(() => props.open, () => emit('close'))
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-40 flex flex-col justify-end sm:justify-center sm:items-center bg-black/40" data-testid="devices-sheet" @click.self="emit('close')">
    <div class="bg-surface rounded-t-2xl sm:rounded-none sm:border-2 sm:border-ink sm:w-full sm:max-w-md max-h-[80%] flex flex-col pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" :aria-label="t('mobile.devicesSheetTitle', { n: total })">
      <div class="shrink-0 flex items-center gap-2 px-3 min-h-[52px] border-b border-border">
        <h2 class="m-0 flex-1 min-w-0 truncate text-base font-extrabold text-ink" data-testid="devices-sheet-title">{{ t('mobile.devicesSheetTitle', { n: total }) }}</h2>
        <button type="button" class="shrink-0 min-w-[44px] min-h-[44px] px-2 rounded-none bg-transparent text-ink font-bold text-sm" data-testid="devices-sheet-close" @click="emit('close')">{{ t('group.close') }}</button>
      </div>
      <ul class="m-0 p-3 flex flex-col gap-2 overflow-y-auto min-h-0" data-testid="devices-list">
        <DeviceListRow v-if="me" :device="me" is-me :pairable="false" />
        <DeviceListRow v-for="d in devices" :key="d.socketId || d.browser" :device="d" :pairable="pairable" />
      </ul>
      <div class="shrink-0 p-3 border-t border-border">
        <button type="button" class="w-full min-h-[48px] rounded-none border-2 border-ink bg-surface text-ink font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="devices-connect" @click="emit('connect')">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>{{ t('mobile.connectDevice') }}
        </button>
      </div>
    </div>
  </div>
</template>
