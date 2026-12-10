<script setup>
/** 모바일 선택 모드 체크박스(보기용): 0 radius, 체크되면 코랄 채움 */
defineProps({ checked: { type: Boolean, default: false } })
</script>
<template>
  <span class="shrink-0 w-6 h-6 inline-flex items-center justify-center rounded-none border-2" :class="checked ? 'bg-primary border-primary text-white' : 'bg-surface border-ink text-transparent'" :data-checked="checked ? 'true' : 'false'" data-testid="select-box" aria-hidden="true">
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7" /></svg>
  </span>
</template>
