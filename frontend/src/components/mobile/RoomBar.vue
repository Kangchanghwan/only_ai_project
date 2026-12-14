<script setup>
/** 공유 탭 상단: 공유 아이콘 + 방 이름(누르면 방 바꾸기 시트) + 오른쪽에 연결된 기기 아바타 겹침 한 버튼(누르면 기기 창) */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NavIcon from './NavIcon.vue'
import RoomAvatars from '../room/RoomAvatars.vue'
import { isValidIdentity } from '../../utils/identity'
const { t } = useI18n()
const props = defineProps({
  label: { type: String, default: '' },
  /** 나를 뺀 접속 기기 */
  others: { type: Array, default: () => [] },
  /** 내 기기 { identity, ... } (아바타 맨 앞, 코랄 링) */
  me: { type: Object, default: null },
  /** 나 혼자일 때 아바타 자리에 "+ 초대" 칩을 보인다 */
  inviteChip: { type: Boolean, default: false }
})
const emit = defineEmits(['devices', 'open', 'invite'])
const all = computed(() => [props.me, ...props.others].filter(Boolean))
const total = computed(() => all.value.length)
const shown = computed(() => all.value.filter((d) => isValidIdentity(d.identity)))
</script>

<template>
  <header class="shrink-0 flex items-center gap-2 px-4 min-h-[52px] border-b border-border bg-surface" data-testid="room-bar">
    <button
      type="button"
      class="flex-1 min-w-0 -ml-4 pl-4 min-h-[52px] flex items-center gap-2 text-left rounded-none bg-transparent"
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
      class="shrink-0 min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-none border-[1.5px] border-ink bg-transparent text-ink text-sm font-extrabold whitespace-nowrap"
      :aria-label="t('mobile.devicesList')"
      aria-haspopup="dialog"
      data-testid="room-bar-devices-count"
      @click="emit('devices')"
    ><span class="w-2 h-2 rounded-full bg-scope-global shrink-0" aria-hidden="true"></span>{{ t('mobile.deviceCount', { count: total }) }}</button>
    <button
      v-if="inviteChip"
      type="button"
      class="shrink-0 min-h-[44px] px-3 rounded-none border-[1.5px] border-primary bg-transparent text-primary text-sm font-extrabold whitespace-nowrap"
      data-testid="room-bar-invite-chip"
      @click="emit('invite')"
    >{{ t('mobile.inviteChip') }}</button>
    <button
      v-else
      type="button"
      class="shrink-0 min-w-[44px] min-h-[44px] pl-2 flex items-center gap-1 rounded-none bg-transparent"
      :aria-label="t('mobile.devicesList')"
      aria-describedby="room-devices-count"
      aria-haspopup="dialog"
      data-testid="room-bar-devices-button"
      @click="emit('devices')"
    >
      <span id="room-devices-count" class="sr-only">{{ t('mobile.devicesCountDesc', { n: total }) }}</span>
      <span class="inline-flex justify-end w-[104px]" data-testid="room-bar-avatar-slot"><RoomAvatars :members="shown" size="xs" overflow="ellipsis" highlight-first loose :max="5" /></span>
    </button>
  </header>
</template>
