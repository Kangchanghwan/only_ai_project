<script setup>
/**
 * 방 이름 앞에 붙는 "지금 접속 중인" 다른 기기(나 제외)의 아바타. 최대 3개를 겹쳐 보이고(왼쪽이 위), 넘치면 +N 원.
 * 접속한 기기가 없으면 방 아이콘(사람들 모양)을 회색으로 보인다.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from './AnimalAvatar.vue'

const { t } = useI18n()
const props = defineProps({
  /** [{ identity }] 지금 접속 중인 다른 기기 (나 제외) */
  members: { type: Array, default: () => [] },
  size: { type: String, default: 'xs' }
})
const MAX = 3
// 3개일 때 +N 원까지 4개가 겹쳐도 탭이 넓어지지 않게 xs는 더 깊게 겹친다
const shown = computed(() => props.members.slice(0, MAX))
const more = computed(() => Math.max(0, props.members.length - MAX))
const box = computed(() => (props.size === 'md' ? 'w-10 h-10' : props.size === 'xs' ? 'w-5 h-5' : 'w-8 h-8'))
const overlap = computed(() => (props.size === 'md' ? '-ml-4' : props.size === 'xs' ? '-ml-2.5' : '-ml-3'))
const ring = computed(() => (props.size === 'xs' ? 'ring-[1.5px]' : 'ring-2'))
const iconPx = computed(() => (props.size === 'md' ? 24 : props.size === 'xs' ? 18 : 20))
const moreText = computed(() => (props.size === 'xs' ? 'text-[9px]' : 'text-[11px]'))
</script>

<template>
  <span class="inline-flex items-center shrink-0" data-testid="room-avatars" :role="members.length === 0 ? 'img' : undefined" :aria-label="members.length === 0 ? t('roomList.noOthers') : undefined" :aria-hidden="members.length > 0 ? 'true' : undefined">
    <span v-if="members.length === 0" class="inline-flex items-center justify-center text-text-secondary" :class="box" data-testid="room-avatars-empty">
      <svg :width="iconPx" :height="iconPx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="group-tab-icon">
        <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17.5 14.2c2.4.3 4 2.1 4 4.8" />
      </svg>
    </span>
    <template v-else>
      <span v-for="(m, i) in shown" :key="i" :class="['inline-flex rounded-full ring-surface', ring, i > 0 ? overlap : '']" :style="{ zIndex: MAX + 1 - i }" data-testid="room-avatar">
        <AnimalAvatar :identity="m.identity" :size="size" />
      </span>
      <span v-if="more > 0" :class="['inline-flex items-center justify-center rounded-full bg-tint text-ink font-bold ring-surface', ring, overlap, box, moreText]" :style="{ zIndex: 0 }" data-testid="room-avatars-more">+{{ more }}</span>
    </template>
  </span>
</template>
