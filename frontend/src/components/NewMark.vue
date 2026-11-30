<script setup>
/**
 * 새 기능 'N' 네모 배지 (부모에 relative 필요). 스크린리더 문구는 버튼 쪽에서 붙인다.
 * placement: 'corner' = 버튼 오른쪽 위 모서리에 걸침, 'icon' = 하단 바 아이콘 오른쪽 위(개수 배지와 같은 자리)
 */
defineProps({ placement: { type: String, default: 'corner' } })
</script>

<template>
  <span
    class="absolute z-10 w-[15px] h-[15px] rounded-none bg-danger text-on-accent text-[10px] leading-[15px] font-extrabold text-center pointer-events-none"
    aria-hidden="true"
    data-testid="new-mark"
    :class="placement === 'icon' ? 'left-[13px] -top-[6px] ring-[1.5px] ring-surface' : '-top-2 -right-2'"
  >N</span>
</template>
