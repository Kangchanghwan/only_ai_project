<script setup>
/** 1:1·그룹 방: 사람 둘 (RoomAvatars 빈 방 아이콘과 같은 모양) */
defineProps({ size: { type: Number, default: 16 } })
</script>

<template>
  <svg class="shrink-0" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="icon-people">
    <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17.5 14.2c2.4.3 4 2.1 4 4.8" />
  </svg>
</template>
