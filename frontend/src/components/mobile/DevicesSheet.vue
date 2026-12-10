<script setup>
/** 연결된 기기 창(아래에서 올라오는 시트): 내 기기 첫 줄 + 모든 기기 세로 목록 + 마지막 "기기 연결" */
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceListRow from './DeviceListRow.vue'
import { useEscapeClose } from '../../composables/useEscapeClose'
const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  devices: { type: Array, default: () => [] },
  me: { type: Object, default: null },
  pairable: { type: Boolean, default: true },
  rerollAvailableAt: { type: Number, default: 0 },
  /** 같은 네트워크 방에서만: 전체 공유 방에는 있고 이 네트워크엔 없는 기기 */
  otherNetwork: { type: Array, default: () => [] },
  otherMore: { type: Number, default: 0 }
})
const emit = defineEmits(['close', 'connect', 'reroll'])
const { t: tr } = useI18n()
const nowMs = ref(Date.now())
let timer = null
watch(() => props.rerollAvailableAt, (at) => {
  clearInterval(timer); timer = null
  nowMs.value = Date.now()
  if (at > nowMs.value) timer = setInterval(() => { nowMs.value = Date.now(); if (nowMs.value >= at) { clearInterval(timer); timer = null } }, 1000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(timer))
const rerollWait = computed(() => props.rerollAvailableAt > nowMs.value)
const otherOpen = ref(false)
const otherCount = computed(() => props.otherNetwork.length + props.otherMore)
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
        <li v-if="me" class="list-none -mt-1 flex items-center gap-2 px-1" data-testid="reroll-row">
          <p class="m-0 flex-1 min-w-0 text-xs text-text-secondary" data-testid="reroll-hint">{{ rerollWait ? tr('mobile.rerollWait') : tr('mobile.rerollHint') }}</p>
          <button type="button" class="shrink-0 min-h-[44px] px-3 rounded-none border-2 border-ink bg-surface text-ink font-bold text-sm disabled:opacity-50" :disabled="rerollWait" :title="tr('identity.rerollTitle')" data-testid="settings-reroll" @click="emit('reroll')">{{ tr('identity.reroll') }}</button>
        </li>
        <DeviceListRow v-for="d in devices" :key="d.socketId || d.browser" :device="d" :pairable="pairable" />
        <li v-if="otherCount > 0" class="list-none flex items-center gap-2 px-1" data-testid="other-network">
          <span class="flex-1 min-w-0 text-sm text-text-secondary">{{ tr('pair.otherNetworkLine', { n: otherCount }) }}</span>
          <button v-if="otherNetwork.length" type="button" class="shrink-0 min-h-[44px] px-2 bg-transparent text-ink font-bold text-sm underline" :aria-expanded="otherOpen ? 'true' : 'false'" data-testid="other-network-toggle" @click="otherOpen = !otherOpen">{{ otherOpen ? tr('pair.otherNetworkHide') : tr('pair.otherNetworkShow') }}</button>
        </li>
        <template v-if="otherOpen">
          <DeviceListRow v-for="d in otherNetwork" :key="'o' + (d.socketId || d.browser)" :device="d" :pairable="pairable" />
        </template>
      </ul>
      <div class="shrink-0 p-3 border-t border-border">
        <button type="button" class="w-full min-h-[48px] rounded-none border-2 border-ink bg-surface text-ink font-extrabold text-sm inline-flex items-center justify-center gap-2" data-testid="devices-connect" @click="emit('connect')">
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>{{ t('mobile.connectDevice') }}
        </button>
      </div>
    </div>
  </div>
</template>
