<script setup>
/**
 * PC 빈 방 초대 패널: 방에 나뿐이고 목록이 비었을 때 목록 자리에 바로 보이는 QR + [링크 복사].
 * 초대 링크·QR 은 초대 시트와 같은 groupRooms.issueInvite 로 만든다(보일 때마다 새 입장권).
 * 예전 방식(1:1) 방은 초대할 수 없어서 "내 휴대폰" QR 주소(legacyUrl)를 그대로 쓴다.
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import QRCode from 'qrcode'
import { useAppStore } from '../../stores/app'

const { t } = useI18n()
const props = defineProps({
  roomId: { type: String, required: true },
  /** 새 방식(그룹) 방이면 true: 초대 입장권을 새로 받는다 */
  group: { type: Boolean, default: false },
  /** 예전 방식 방의 "내 휴대폰" 주소 */
  legacyUrl: { type: String, default: '' }
})

const groupRooms = useAppStore().ctx?.groupRooms
const url = ref('')
const qr = ref('')
const failed = ref(false)
let seq = 0
let alive = true
onBeforeUnmount(() => { alive = false })

async function load() {
  const my = ++seq
  url.value = ''; qr.value = ''; failed.value = false
  try {
    if (props.group) {
      if (!groupRooms?.issueInvite) throw new Error('NO_INVITE')
      const r = await groupRooms.issueInvite(props.roomId)
      if (!alive || my !== seq) return
      url.value = r.url; qr.value = r.qrDataUrl
    } else {
      if (!props.legacyUrl) return
      const img = await QRCode.toDataURL(props.legacyUrl, { errorCorrectionLevel: 'M', margin: 2, width: 320 })
      if (!alive || my !== seq) return
      url.value = props.legacyUrl; qr.value = img
    }
  } catch {
    if (alive && my === seq) failed.value = true
  }
}
watch(() => [props.roomId, props.group, props.legacyUrl], load, { immediate: true })

function copy() { groupRooms?.copyUrl?.(url.value) }
</script>

<template>
  <section class="mt-6 flex flex-col items-center text-center rounded-none border border-scope-private bg-scope-private/10 p-6" data-testid="invite-panel">
    <h2 class="m-0 text-base font-extrabold text-ink" data-testid="invite-panel-title">{{ t('group.panelTitle') }}</h2>
    <div class="mt-4 w-[220px] h-[220px] bg-white border border-border flex items-center justify-center">
      <img v-if="qr" :src="qr" width="220" height="220" alt="QR" class="w-full h-full" data-testid="invite-panel-qr" />
      <p v-else-if="failed" class="m-0 px-3 text-xs text-text-secondary" data-testid="invite-panel-failed">{{ t('group.failed') }}</p>
      <div v-else class="w-full h-full bg-background animate-pulse" aria-hidden="true" data-testid="invite-panel-loading"></div>
    </div>
    <p class="m-0 mt-3 text-sm text-text-primary" data-testid="invite-panel-hint">{{ t('group.panelHint') }}</p>
    <button type="button" class="mt-4 min-h-[44px] px-5 rounded-none border border-scope-private bg-surface text-scope-private text-sm font-semibold disabled:opacity-40" :disabled="!url" data-testid="invite-panel-copy" @click="copy">{{ t('group.panelCopy') }}</button>
  </section>
</template>
