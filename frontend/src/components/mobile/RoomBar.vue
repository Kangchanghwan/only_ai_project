<script setup>
/** 공유 탭 상단: 공유 아이콘 + 방 이름(누르면 방 바꾸기 시트) + 오른쪽에 연결된 기기 아바타 겹침 한 버튼(누르면 기기 창) */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NavIcon from './NavIcon.vue'
import AnimalAvatar from '../AnimalAvatar.vue'
import { isValidIdentity } from '../../utils/identity'
const { t } = useI18n()
const props = defineProps({
  label: { type: String, default: '' },
  /** 나를 뺀 접속 기기 */
  others: { type: Array, default: () => [] },
  /** 내 기기 { identity, ... } (아바타 맨 앞, 코랄 링) */
  me: { type: Object, default: null }
})
const emit = defineEmits(['devices', 'open'])
const MAX = 5
const all = computed(() => [props.me, ...props.others].filter(Boolean))
const total = computed(() => all.value.length)
const shown = computed(() => all.value.filter((d) => isValidIdentity(d.identity)).slice(0, MAX))
const more = computed(() => Math.max(0, total.value - shown.value.length))
</script>

<template>
  <header class="shrink-0 flex items-center gap-2 px-3 min-h-[52px] border-b border-border bg-surface" data-testid="room-bar">
    <button
      type="button"
      class="flex-1 min-w-0 -ml-3 pl-3 min-h-[52px] flex items-center gap-2 text-left rounded-none bg-transparent"
      :aria-label="t('mobile.switchRoom')"
      aria-haspopup="dialog"
      data-testid="room-bar-switch"
      @click="emit('open')"
    >
      <NavIcon name="share" class="text-ink" data-testid="header-icon" />
      <h1 class="m-0 flex-1 min-w-0 truncate font-extrabold text-ink text-base" data-testid="room-bar-name">{{ label }}</h1>
    </button>
    <button
      type="button"
      class="shrink-0 min-w-[44px] min-h-[44px] -mr-1 px-1 flex items-center gap-1 rounded-none bg-transparent"
      :aria-label="t('mobile.devicesAria', { n: total })"
      aria-haspopup="dialog"
      data-testid="room-bar-devices-button"
      @click="emit('devices')"
    >
      <span class="flex items-center">
        <span v-for="(d, i) in shown" :key="d.socketId || i" class="inline-flex rounded-full ring-2" :class="[i ? '-ml-2' : '', d === me ? 'ring-primary' : 'ring-surface']" data-testid="header-avatar" :data-me="d === me ? 'true' : undefined"><AnimalAvatar :identity="d.identity" size="xs" /></span>
      </span>
      <span v-if="more > 0" class="text-xs font-extrabold text-ink tabular-nums" data-testid="header-avatars-more">+{{ more }}</span>
    </button>
  </header>
</template>
