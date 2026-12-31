<script setup>
/** QR을 찍고 들어온 기기: 상대 PC가 수락할 때까지 무엇을 기다리는지 방 화면에 바로 알린다 (기기 창을 열지 않아도 보이게) */
import { useI18n } from 'vue-i18n'

defineProps({
  /** 보낸 요청의 세션. 요청을 보내는 순간에는 아직 없다 */
  sessionId: { type: String, default: '' }
})
const emit = defineEmits(['cancel'])
const { t } = useI18n()
</script>

<template>
  <div class="flex items-center gap-3 rounded-none border-2 border-scope-private bg-scope-private/5 p-3" dir="auto" data-testid="qr-wait-notice">
    <span class="qr-wait-spin shrink-0" aria-hidden="true"></span>
    <div class="flex-1 min-w-0" role="status">
      <p class="m-0 text-sm font-extrabold text-ink">{{ t('pair.pending') }}</p>
      <p class="m-0 mt-0.5 text-sm text-text-primary">{{ t('qrLink.waiting') }}</p>
    </div>
    <button v-if="sessionId" type="button" class="shrink-0 min-h-[44px] px-3 rounded-none border border-ink bg-surface text-ink text-sm font-bold" data-testid="qr-wait-cancel" @click="emit('cancel', sessionId)">{{ t('pair.cancel') }}</button>
  </div>
</template>

<style scoped>
.qr-wait-spin { width: 20px; height: 20px; border: 3px solid var(--color-border); border-top-color: var(--color-scope-private); border-radius: 50%; animation: qr-wait-rot 0.9s linear infinite; }
@keyframes qr-wait-rot { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .qr-wait-spin { animation: none; } }
</style>
