<script setup>
/**
 * 방 이름 앞에 붙는 "지금 접속 중인" 다른 기기(나 제외)의 아바타. 최대 3개를 겹쳐 보이고(왼쪽이 위), 넘치면 +N 원.
 * 접속한 기기가 없으면 방 아이콘(사람들 모양)을 회색으로 보인다.
 */
import { computed } from 'vue'
import AnimalAvatar from '../devices/AnimalAvatar.vue'

const props = defineProps({
  /** [{ identity }] 지금 접속 중인 다른 기기 (나 제외) */
  members: { type: Array, default: () => [] },
  size: { type: String, default: 'xs' },
  /** 'count'(기본, +N 원) | 'ellipsis'(3개 뒤에 … 만 표시, +N 없음) */
  overflow: { type: String, default: 'count' },
  /** true면 아바타 3개 + …이 들어가는 고정 폭 칸(왼쪽 정렬): 방 이름 시작 위치를 모든 행에서 같게 */
  fixed: { type: Boolean, default: false },
  /** true면 첫 아바타(내 기기)에 코랄 링을 둔다(모바일 헤더) */
  highlightFirst: { type: Boolean, default: false },
  /** true면 겹침을 줄여 아바타가 더 보이게 한다(모바일 헤더) */
  loose: { type: Boolean, default: false },
  /** 보여 줄 아바타 최대 개수(기본 3, 모바일 헤더는 5) */
  max: { type: Number, default: 3 }
})
// 3개일 때 +N 원까지 4개가 겹쳐도 탭이 넓어지지 않게 xs는 더 깊게 겹친다
const shown = computed(() => props.members.slice(0, props.max))
const more = computed(() => Math.max(0, props.members.length - props.max))
const box = computed(() => (props.size === 'md' ? 'w-10 h-10' : props.size === 'xs' ? 'w-5 h-5' : 'w-8 h-8'))
const overlap = computed(() => (props.size === 'md' ? '-ml-4' : props.size === 'xs' ? (props.loose ? '-ml-1' : '-ml-2.5') : '-ml-3'))
const ring = computed(() => (props.size === 'xs' ? 'ring-[1.5px]' : 'ring-2'))
const AV = { md: 40, sm: 32, xs: 20 }
const STEP = { md: 24, sm: 20, xs: 10 } // 겹친 뒤 아바타 하나가 더 차지하는 폭
const ELLIPSIS_W = 14
const slotPx = computed(() => {
  const a = AV[props.size] ?? 20
  return a + (props.max - 1) * (STEP[props.size] ?? 10) + ELLIPSIS_W
})
const slotStyle = computed(() => (props.fixed ? { width: `${slotPx.value}px` } : null))
const showEllipsis = computed(() => props.overflow === 'ellipsis' && more.value > 0)
const showCount = computed(() => props.overflow !== 'ellipsis' && more.value > 0)
const iconPx = computed(() => (props.size === 'md' ? 24 : props.size === 'xs' ? 18 : 20))
const moreText = computed(() => (props.size === 'xs' ? 'text-[9px]' : 'text-[11px]'))
</script>

<template>
  <span class="inline-flex items-center shrink-0" :class="fixed ? 'justify-start overflow-hidden' : ''" :style="slotStyle" data-testid="room-avatars" aria-hidden="true">
    <span v-if="members.length === 0" class="inline-flex items-center justify-center text-text-secondary" :class="box" data-testid="room-avatars-empty">
      <svg :width="iconPx" :height="iconPx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="group-tab-icon">
        <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17.5 14.2c2.4.3 4 2.1 4 4.8" />
      </svg>
    </span>
    <template v-else>
      <span v-for="(m, i) in shown" :key="i" :class="['inline-flex rounded-full', highlightFirst && i === 0 ? 'ring-primary' : 'ring-surface', ring, i > 0 ? overlap : '']" :style="{ zIndex: max + 1 - i }" data-testid="room-avatar">
        <AnimalAvatar :identity="m.identity" :size="size" />
      </span>
      <span v-if="showEllipsis" class="ml-0.5 inline-flex items-center text-text-secondary font-bold leading-none text-sm" data-testid="room-avatars-ellipsis">…</span>
      <span v-if="showCount" :class="['inline-flex items-center justify-center rounded-full bg-tint text-ink font-bold ring-surface', ring, overlap, box, moreText]" :style="{ zIndex: 0 }" data-testid="room-avatars-more">+{{ more }}</span>
    </template>
  </span>
</template>
