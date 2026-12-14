<script setup>
/**
 * PC 빈 방 초대 패널: 방에 나뿐이고 목록이 비었을 때 목록 자리에 바로 보이는 QR + [링크 복사].
 * 초대 링크·QR 은 초대 시트와 같은 groupRooms.issueInvite 로 만든다(보일 때마다 새 입장권).
 * 예전 방식(1:1) 방은 초대할 수 없어서 "내 휴대폰" QR 주소(legacyUrl)를 그대로 쓴다.
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import QRCode from '../../utils/lazyQrcode'
import { useAppStore } from '../../stores/app'

const { t } = useI18n()
const props = defineProps({
  roomId: { type: String, required: true },
  /** 새 방식(그룹) 방이면 true: 초대 입장권을 새로 받는다 */
  group: { type: Boolean, default: false },
  /** 예전 방식 방의 "내 휴대폰" 주소 */
  legacyUrl: { type: String, default: '' },
  /** 'private'(파랑, 방) | 'ip'(코랄, 같은 네트워크) */
  accent: { type: String, default: 'private' },
  /** 기본 안내 대신 쓸 문구(같은 네트워크) */
  hint: { type: String, default: '' },
  /** 안내 아래 작은 보조 문구 */
  note: { type: String, default: '' }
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
  <section class="flex flex-col items-center text-center rounded-none border p-6" :class="accent === 'ip' ? 'border-ink bg-surface' : 'border-scope-private bg-scope-private/10'" data-testid="invite-panel" :data-accent="accent">
    <h2 class="m-0 text-base font-extrabold text-ink" data-testid="invite-panel-title">{{ t('group.panelTitle') }}</h2>
    <div class="mt-4 w-[220px] h-[220px] bg-white border border-border flex items-center justify-center">
      <img v-if="qr" :src="qr" width="220" height="220" alt="QR" class="w-full h-full" data-testid="invite-panel-qr" />
      <p v-else-if="failed" class="m-0 px-3 text-xs text-text-secondary" data-testid="invite-panel-failed">{{ t('group.failed') }}</p>
      <div v-else class="w-full h-full bg-background animate-pulse" aria-hidden="true" data-testid="invite-panel-loading"></div>
    </div>
    <p class="m-0 mt-3 text-sm text-text-primary" data-testid="invite-panel-hint">{{ hint || t('group.panelHint') }}</p>
    <p v-if="note" class="m-0 mt-1 text-xs text-text-secondary" data-testid="invite-panel-note">{{ note }}</p>
    <button type="button" class="mt-4 min-h-[44px] px-5 rounded-none border bg-surface text-sm font-semibold disabled:opacity-40" :class="accent === 'ip' ? 'border-primary text-primary' : 'border-scope-private text-scope-private'" :disabled="!url" data-testid="invite-panel-copy" @click="copy">{{ t('group.panelCopy') }}</button>
  </section>
</template>
