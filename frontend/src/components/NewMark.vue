<script setup>
/** 새 기능 버튼 오른쪽 위 모서리에 걸치는 'N' 네모 배지 (부모에 relative 필요). 스크린리더 문구는 버튼 쪽에서 붙인다. */
</script>

<template>
  <span
    class="absolute -top-2 -right-2 z-10 w-[15px] h-[15px] rounded-none bg-danger text-on-accent text-[10px] leading-[15px] font-extrabold text-center pointer-events-none"
    aria-hidden="true"
    data-testid="new-mark"
  >N</span>
</template>
