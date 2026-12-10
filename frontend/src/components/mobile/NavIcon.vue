<script setup>
/** 하단 내비와 각 탭 머리줄이 같이 쓰는 아이콘(공유 / 방 / 설정) */
defineProps({ name: { type: String, required: true } })
const PATHS = {
  share: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  rooms: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  settings: 'M4 6h16M4 12h16M4 18h16'
}
</script>

<template>
  <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" :data-nav-icon="name"><path :d="PATHS[name]" /></svg>
</template>
