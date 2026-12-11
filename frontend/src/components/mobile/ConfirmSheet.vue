<script setup>
/** 모바일 확인 시트(window.confirm 대체): 제목 + 설명 + [취소] [확인] */
import { ref, watch, computed, onBeforeUnmount } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useEventListener } from '@vueuse/core'
const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  body: { type: String, default: '' },
  okLabel: { type: String, default: '' },
  cancelLabel: { type: String, default: '' },
  /** 선택지(있으면 제목·설명 아래 칸으로 나온다): [{ value, label, title?, body? }]. 첫 칸이 기본 */
  choices: { type: Array, default: null }
})
const picked = ref(null)
watch(() => [props.open, props.choices], () => { picked.value = props.choices?.[0]?.value ?? null }, { immediate: true })
const current = computed(() => props.choices?.find((c) => c.value === picked.value) || null)
const shownTitle = computed(() => current.value?.title || props.title)
const shownBody = computed(() => current.value?.body || props.body)
const emit = defineEmits(['ok', 'cancel'])
useOverlay('confirm', { open: () => props.open, onClose: () => emit('cancel'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다
// Esc는 가장 위 층인 이 창만 닫는다: window 캡처 단계에서 먼저 받아 아래 층(선택 모드 등)으로 전달하지 않는다
const onKey = (e) => {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopImmediatePropagation()
  emit('cancel')
}
useEventListener(() => (props.open ? window : null), 'keydown', onKey, { capture: true })
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
    <div v-if="open" class="fixed inset-0 z-[60] flex flex-col justify-end sm:justify-center sm:items-center bg-black/40" data-testid="confirm-sheet" @click.self="emit('cancel')">
      <div class="mx-auto w-full max-w-[28rem] bg-surface rounded-t-2xl sm:rounded-none sm:border-2 sm:border-ink sm:max-w-[420px] sm:w-[420px] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" role="alertdialog" aria-modal="true" :aria-label="title">
        <h2 class="m-0 text-base font-extrabold text-ink" data-testid="confirm-title">{{ shownTitle }}</h2>
        <p class="mt-2 mb-4 text-sm text-text-secondary" data-testid="confirm-body">{{ shownBody }}</p>
        <div v-if="choices" class="flex mb-4" role="radiogroup" data-testid="confirm-choices">
          <button v-for="c in choices" :key="c.value" type="button" role="radio" :aria-checked="picked === c.value ? 'true' : 'false'" class="flex-1 min-h-[44px] rounded-none border-2 border-ink text-sm font-extrabold" :class="picked === c.value ? 'bg-ink text-on-ink' : 'bg-surface text-ink'" :data-testid="'confirm-choice-' + c.value" @click.stop="picked = c.value">{{ c.label }}</button>
        </div>
        <div class="flex gap-2">
          <button type="button" class="flex-1 min-h-[48px] rounded-none border-2 border-ink bg-surface text-ink font-extrabold text-sm" data-testid="confirm-cancel" @click.stop="emit('cancel')">{{ cancelLabel }}</button>
          <button type="button" class="flex-1 min-h-[48px] rounded-none border-2 border-danger bg-danger text-on-accent font-extrabold text-sm" data-testid="confirm-ok" @click.stop="emit('ok', picked)">{{ okLabel }}</button>
        </div>
      </div>
    </div>
    </Transition>
  </Teleport>
</template>
