<script setup>
/** ⋯ 메뉴 맨 위: 내가 보낸 파일을 받은 기기 목록. 받은 기기가 없으면 아무것도 그리지 않는다 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { deviceName, identityName } from '../../utils/identity'

const { t } = useI18n()
const props = defineProps({ devices: { type: Array, default: () => [] } })
/** 이만큼까지는 다 보이고, 넘으면 이만큼만 보이고 나머지는 "외 N대" */
const SHOWN = 3
const shown = computed(() => props.devices.slice(0, SHOWN))
const rest = computed(() => props.devices.length - shown.value.length)
const line = (d) => [d.identity ? identityName(d.identity, t) : '', deviceName(d, t)].filter(Boolean).join(' · ')
</script>

<template>
  <div v-if="devices.length" class="px-4 pb-3 mb-1 border-b border-border text-xs text-text-secondary" data-testid="received-devices">
    <p class="m-0 font-bold text-ink">{{ t('file.receivedDevices', { count: devices.length }) }}</p>
    <p v-for="(d, i) in shown" :key="i" class="m-0 mt-1 truncate">{{ line(d) }}</p>
    <p v-if="rest > 0" class="m-0 mt-1" data-testid="received-more">{{ t('file.receivedMore', { count: rest }) }}</p>
  </div>
</template>
