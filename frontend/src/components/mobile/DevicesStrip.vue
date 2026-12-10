<script setup>
/** 공유 탭 2행: 현재 방에 접속한 "다른" 기기 칩(아바타 + 동물 이름 + 기기·브라우저). 혼자면 안내와 "기기 연결" 버튼 */
import { useI18n } from 'vue-i18n'
import AnimalAvatar from '../AnimalAvatar.vue'
import { isValidIdentity, identityName, deviceAndBrowser } from '../../utils/identity'
const { t } = useI18n()
defineProps({ devices: { type: Array, default: () => [] } })
const emit = defineEmits(['connect'])
const label = (d) => (isValidIdentity(d.identity) ? identityName(d.identity, t) : `${d.browser || ''} ${d.os || ''}`.trim())
</script>

<template>
  <div class="shrink-0 flex items-center min-h-[40px] border-b border-border bg-surface px-3" data-testid="devices-strip">
    <div v-if="devices.length" class="flex items-center gap-2 overflow-x-auto py-1 w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="devices-chips">
      <span
        v-for="d in devices"
        :key="d.socketId || label(d)"
        class="shrink-0 inline-flex items-center gap-1.5 min-h-[32px] pl-1 pr-2.5 border border-border bg-surface rounded-none"
        data-testid="device-chip"
      >
        <AnimalAvatar v-if="isValidIdentity(d.identity)" :identity="d.identity" size="xs" />
        <span class="text-sm font-bold text-ink whitespace-nowrap">{{ label(d) }}</span>
        <span class="text-xs text-text-secondary whitespace-nowrap">{{ deviceAndBrowser(d, t) }}</span>
      </span>
    </div>
    <div v-else class="flex items-center justify-between gap-2 w-full" data-testid="devices-alone">
      <span class="text-sm text-text-secondary">{{ t('mobile.noOtherDevices') }}</span>
      <button type="button" class="min-h-[32px] px-2 rounded-none bg-transparent text-ink text-sm font-bold underline" data-testid="devices-connect" @click="emit('connect')">{{ t('mobile.connectDevice') }}</button>
    </div>
  </div>
</template>
