<script setup>
/**
 * 방 이름 앞에 붙는 "나를 뺀" 구성원 아바타. 최대 2개를 겹쳐 보이고, 넘치면 +N.
 * 아무도 없으면 흐린 빈 동그라미. 지금 접속하지 않은 구성원은 마지막으로 본 아바타를 흐리게 보인다.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from './AnimalAvatar.vue'

const { t } = useI18n()
const props = defineProps({
  /** [{ identity, online }] 나를 뺀 구성원 (접속 중인 기기가 앞) */
  members: { type: Array, default: () => [] },
  size: { type: String, default: 'xs' }
})
const MAX = 2
const shown = computed(() => props.members.slice(0, MAX))
const more = computed(() => Math.max(0, props.members.length - MAX))
const dot = computed(() => (props.size === 'md' ? 'w-10 h-10' : props.size === 'xs' ? 'w-5 h-5' : 'w-8 h-8'))
const overlap = computed(() => (props.size === 'md' ? '-ml-3' : props.size === 'xs' ? '-ml-2' : '-ml-2.5'))
</script>

<template>
  <span class="inline-flex items-center shrink-0" data-testid="room-avatars" :role="members.length === 0 ? 'img' : undefined" :aria-label="members.length === 0 ? t('roomList.noOthers') : undefined" :aria-hidden="members.length > 0 ? 'true' : undefined">
    <span v-if="members.length === 0" class="inline-block rounded-full border border-dashed border-text-secondary opacity-50" :class="dot" data-testid="room-avatars-empty"></span>
    <template v-else>
      <span v-for="(m, i) in shown" :key="i" :class="['inline-flex rounded-full ring-2 ring-surface', i > 0 ? overlap : '', m.online ? '' : 'opacity-50']" :data-online="m.online ? 'true' : 'false'" data-testid="room-avatar">
        <AnimalAvatar :identity="m.identity" :size="size" :gray="!m.online" />
      </span>
      <span v-if="more > 0" class="ml-1 text-[11px] font-bold text-text-secondary" data-testid="room-avatars-more">+{{ more }}</span>
    </template>
  </span>
</template>
