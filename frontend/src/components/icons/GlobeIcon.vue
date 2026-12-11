<script setup>
/** 전체 공유: 지구본(원 + 경선 + 위선). 16px 기본, 2px 선, currentColor */
defineProps({ size: { type: Number, default: 16 } })
</script>

<template>
  <svg class="shrink-0" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="icon-globe">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a14.5 14.5 0 0 1 0 20 14.5 14.5 0 0 1 0-20" />
    <path d="M2 12h20" />
  </svg>
</template>
