<script setup>
/** 공유 탭 상단: 로고 + 현재 방(범위 색 네모 + 이름 ▾) + 연결된 기기 아바타·수 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from '../AnimalAvatar.vue'
import { isValidIdentity } from '../../utils/identity'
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
const square = computed(() => (props.kind === 'global' ? 'bg-scope-global' : props.kind === 'private' ? 'bg-scope-private' : 'bg-primary'))
const shown = computed(() => [props.me ? { identity: props.me } : null, ...props.others].filter((d) => d && isValidIdentity(d.identity)).slice(0, 4))
</script>

<template>
  <header class="shrink-0 flex items-center gap-2 px-3 min-h-[52px] border-b border-border bg-surface" data-testid="room-bar">
    <img src="/favicon.svg" :alt="t('mobile.logoAlt')" class="w-6 h-6 shrink-0" width="24" height="24" />
    <button
      type="button"
      class="flex-1 min-w-0 min-h-[44px] flex items-center gap-2 text-left rounded-none bg-transparent"
      :aria-label="t('mobile.switchRoom')"
      aria-haspopup="dialog"
      data-testid="room-bar-switch"
      @click="emit('open')"
    >
      <span class="w-3 h-3 shrink-0" :class="square" aria-hidden="true"></span>
      <span class="truncate font-extrabold text-ink text-base">{{ label }}</span>
      <span class="text-ink text-xs shrink-0" aria-hidden="true">▾</span>
    </button>
    <div class="shrink-0 flex items-center gap-1.5" :title="t('mobile.devicesCount', { count })" data-testid="room-bar-devices">
      <span class="flex items-center">
        <span v-for="(d, i) in shown" :key="i" :class="i ? '-ml-2' : ''" class="rounded-full ring-2 ring-surface inline-flex">
          <AnimalAvatar :identity="d.identity" size="xs" />
        </span>
      </span>
      <span class="text-sm font-bold text-ink tabular-nums">{{ count }}</span>
    </div>
  </header>
</template>
