<script setup>
/** 공통 펼침/이동 화살표(꺾쇠). dir: down(기본) | up | right. right는 RTL 문서에서 왼쪽을 가리킨다. 회전은 transition 한다 */
import { computed } from 'vue'
const props = defineProps({
  dir: { type: String, default: 'down', validator: (v) => ['down', 'up', 'right'].includes(v) },
  size: { type: Number, default: 18 }
})
const cls = computed(() => `chevron-icon chevron-${props.dir}`)
</script>

<template>
  <svg :class="cls" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :data-dir="dir" data-testid="icon-chevron">
    <polyline points="6 9 12 15 18 9" />
  </svg>
</template>

<style scoped>
.chevron-icon { flex-shrink: 0; transition: transform 0.15s ease; }
.chevron-down { transform: rotate(0deg); }
.chevron-up { transform: rotate(180deg); }
.chevron-right { transform: rotate(-90deg); }
:global([dir='rtl']) .chevron-right { transform: rotate(90deg); }
</style>
