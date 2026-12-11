<script setup>
/**
 * 시트·모달 공통 껍데기: body 로 텔레포트한 배경(바깥을 누르면 close) + 슬롯 + 오버레이 스택 등록(뒤로 가기·Esc).
 * 배경 클래스(색·정렬·z-index)와 data-testid 는 쓰는 쪽이 그대로 넘긴다 (화면은 시트마다 다르다).
 * 쓰는 쪽은 내용(role="dialog" 상자)만 슬롯에 둔다.
 */
import { useOverlay } from '../../composables/ui/useOverlay'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  open: { type: Boolean, default: false },
  /** 배경 div 의 클래스 (예: 'fixed inset-0 z-[80] bg-black/60 flex items-end sm:items-center justify-center sm:p-4') */
  backdropClass: { type: String, default: 'fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center' },
  /** 배경 바깥 누름으로 닫기 */
  closeOnBackdrop: { type: Boolean, default: true },
  /** Esc 로도 닫기 (자체 Esc 처리가 있으면 false) */
  esc: { type: Boolean, default: false },
  modal: { type: Boolean, default: true },
  overlayId: { type: String, default: 'base-sheet' }
})
const emit = defineEmits(['close'])
useOverlay(props.overlayId, { open: () => props.open, onClose: () => emit('close'), esc: props.esc, modal: props.modal })
function onBackdrop() { if (props.closeOnBackdrop) emit('close') }
</script>

<template>
  <Teleport to="body">
    <div v-if="open" :class="backdropClass" v-bind="$attrs" @click.self="onBackdrop">
      <slot />
    </div>
  </Teleport>
</template>
