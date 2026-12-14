<script setup>
/**
 * 휴대폰으로 여는 QR 패널: QR 그림(140px) + 두 줄 안내. 방 초대 창(내 휴대폰 탭·1:1 시트)과 PhoneConnectSheet가 함께 쓴다.
 */
import { ref, computed, watch } from 'vue'
import QRCode from '../../utils/lazyQrcode.js'
import { EMPTY_STATE_QR_URL } from '../../utils/emptyState'

const props = defineProps({
  /** QR에 담을 주소. 없으면 고정 주소 */
  qrUrl: { type: String, default: '' },
  line1: { type: String, default: '' },
  /** 모바일에서 안내 두 줄 숨김(시트가 자체 안내를 보여 줄 때) */
  hideLinesOnMobile: { type: Boolean, default: false },
  line2: { type: String, default: '' },
  /** 둘째 줄 글자색 클래스 (기본 보조색) */
  line2Class: { type: String, default: 'text-text-secondary' },
  /** 'large' = 화면 폭 70%(최대 280px), 기본 140px */
  size: { type: String, default: 'normal' },
  /** 둘째 줄 대신 [{ title, desc }] 두 줄을 왼쪽 정렬로 보인다 (같은 네트워크 초대 창). 없으면 기존 모양 */
  rows: { type: Array, default: () => [] }
})
const large = computed(() => props.size === 'large')

const qrDataUrl = ref('')
const qrValue = ref('')
async function makeQr() {
  const value = props.qrUrl || EMPTY_STATE_QR_URL
  if (qrDataUrl.value && qrValue.value === value) return
  try {
    const url = await QRCode.toDataURL(value, { width: 420, margin: 2, errorCorrectionLevel: 'L', color: { dark: '#000000', light: '#ffffff' } })
    if ((props.qrUrl || EMPTY_STATE_QR_URL) !== value) return // 그사이 회차·방이 바뀌었다
    qrDataUrl.value = url
    qrValue.value = value
  } catch { /* QR 실패 시 안내 문구만 보인다 */ }
}
watch(() => props.qrUrl, () => { makeQr() }, { immediate: true })
</script>

<template>
  <div class="flex flex-col items-center gap-1.5 text-center" data-testid="wake-qr-panel">
    <img v-if="qrDataUrl" :src="qrDataUrl" :data-qr-value="qrValue" :width="large ? 280 : 140" :height="large ? 280 : 140" alt="QR" :class="['block mb-1 rounded-none bg-white border border-border', large ? 'w-[min(70vw,280px)] h-auto aspect-square [image-rendering:pixelated]' : '']" data-testid="wake-qr-img" />
    <div v-else :class="['mb-1 rounded-none bg-tint border border-border', large ? 'w-[min(70vw,280px)] aspect-square' : 'w-[140px] h-[140px]']" aria-hidden="true"></div>
    <template v-if="rows.length">
      <div class="w-full flex flex-col gap-1.5 text-left" :class="hideLinesOnMobile ? 'max-sm:hidden' : ''">
        <p class="m-0 text-sm font-bold text-ink" data-testid="wake-qr-line1">{{ line1 }}</p>
        <div class="flex flex-col gap-1" data-testid="wake-qr-line2">
          <p v-for="(r, i) in rows" :key="i" class="m-0 text-xs text-text-secondary" data-testid="wake-qr-row"><b class="font-extrabold text-ink">{{ r.title }}</b><br />{{ r.desc }}</p>
        </div>
      </div>
    </template>
    <template v-else>
      <p class="m-0 text-sm font-bold text-ink" :class="hideLinesOnMobile ? 'max-sm:hidden' : ''" data-testid="wake-qr-line1">{{ line1 }}</p>
      <p class="m-0 text-xs" :class="[line2Class, hideLinesOnMobile ? 'max-sm:hidden' : '']" data-testid="wake-qr-line2">{{ line2 }}</p>
    </template>
  </div>
</template>
