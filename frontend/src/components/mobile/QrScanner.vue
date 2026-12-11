<script setup>
/**
 * 앱 안 QR 스캐너. 눌렀을 때만 카메라(뒷면)를 켠다. BarcodeDetector가 있는 브라우저에서 읽고,
 * 없으면(또는 카메라를 못 쓰면) 폰 기본 카메라 앱으로 찍어 달라고 안내한다.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
const emit = defineEmits(['close', 'result'])
useOverlay('qr-scanner', { open: () => true, onClose: () => emit('close'), esc: false }) // 마운트된 동안 열림
const video = ref(null)
const problem = ref('') // '' | 'unsupported' | 'denied'
let stream = null
let timer = null
let stopped = false

function stop() {
  stopped = true
  clearInterval(timer); timer = null
  stream?.getTracks().forEach((tr) => tr.stop())
  stream = null
}
function close() { stop(); emit('close') }

onMounted(async () => {
  const hasDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window
  if (!hasDetector || !navigator.mediaDevices?.getUserMedia) { problem.value = 'unsupported'; return }
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    if (stopped) { stop(); return }
    const el = video.value
    el.srcObject = stream
    await el.play().catch(() => {})
    let busy = false
    timer = setInterval(async () => {
      if (busy || stopped || el.readyState < 2) return
      busy = true
      try {
        const found = await detector.detect(el)
        const raw = found?.[0]?.rawValue
        if (raw) { stop(); emit('result', raw) }
      } catch { /* 한 프레임 실패는 무시 */ }
      busy = false
    }, 250)
  } catch {
    stop()
    problem.value = 'denied'
  }
})
onBeforeUnmount(stop)
</script>

<template>
  <div class="fixed inset-0 z-[80] bg-ink text-on-ink flex flex-col" role="dialog" aria-modal="true" :aria-label="t('mobile.scanTitle')" data-testid="qr-scanner">
    <div class="shrink-0 min-h-[52px] px-3 flex items-center justify-between border-b border-on-ink">
      <h2 class="m-0 text-base font-extrabold">{{ t('mobile.scanTitle') }}</h2>
      <button type="button" class="min-h-[44px] px-3 bg-transparent text-on-ink font-bold text-sm" data-testid="qr-scanner-close" @click="close">{{ t('mobile.scanClose') }}</button>
    </div>
    <div class="flex-1 min-h-0 flex items-center justify-center p-4">
      <p v-if="problem" class="m-0 text-center text-base leading-7" role="status" data-testid="qr-scanner-problem">{{ problem === 'denied' ? t('mobile.scanDenied') : t('mobile.scanUnsupported') }}</p>
      <video v-else ref="video" class="w-full max-h-full object-cover border-2 border-on-ink" playsinline muted data-testid="qr-scanner-video"></video>
    </div>
    <p v-if="!problem" class="shrink-0 m-0 px-4 pb-6 text-center text-sm">{{ t('mobile.scanHint') }}</p>
  </div>
</template>
