<script setup>
/** 같은 네트워크: 와이파이 부채꼴(호 3개 + 점). 16px 기본, 2px 선, currentColor */
defineProps({ size: { type: Number, default: 16 } })
</script>

<template>
  <svg class="shrink-0" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="icon-wifi">
    <path d="M2 8.8a15 15 0 0 1 20 0" />
    <path d="M5 12.6a10 10 0 0 1 14 0" />
    <path d="M8.5 16.4a5 5 0 0 1 7 0" />
    <circle cx="12" cy="20" r="1" fill="currentColor" />
  </svg>
</template>
