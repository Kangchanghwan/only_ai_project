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
  legacyUrl: { type: String, default: '' },
  /** 'private'(파랑, 방) | 'ip'(코랄, 같은 네트워크) */
  accent: { type: String, default: 'private' },
  /** 기본 안내 대신 쓸 문구(같은 네트워크) */
  hint: { type: String, default: '' },
  /** 안내 아래 작은 보조 문구 */
  note: { type: String, default: '' },
  /** 기본 제목 대신 쓸 문구 */
  title: { type: String, default: '' },
  /** 'stack' = 가운데 정렬 큰 QR | 'row' = 입력 상자 아래 한 줄(QR 왼쪽, 안내 오른쪽) */
  layout: { type: String, default: 'stack' }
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
  <section class="flex rounded-none border" :class="[accent === 'ip' ? 'border-ink bg-surface' : 'border-scope-private bg-scope-private/10', layout === 'row' ? 'flex-row items-center gap-5 p-4 text-left' : 'flex-col items-center text-center p-6']" data-testid="invite-panel" :data-accent="accent" :data-layout="layout">
    <h2 v-if="layout !== 'row'" class="m-0 text-base font-extrabold text-ink" data-testid="invite-panel-title">{{ title || t('group.panelTitle') }}</h2>
    <div class="shrink-0 bg-white border border-border flex items-center justify-center" :class="layout === 'row' ? 'w-[148px] h-[148px]' : 'mt-4 w-[220px] h-[220px]'">
      <img v-if="qr" :src="qr" width="220" height="220" alt="QR" class="w-full h-full" data-testid="invite-panel-qr" />
      <p v-else-if="failed" class="m-0 px-3 text-xs text-text-secondary" data-testid="invite-panel-failed">{{ t('group.failed') }}</p>
      <div v-else class="w-full h-full bg-background animate-pulse" aria-hidden="true" data-testid="invite-panel-loading"></div>
    </div>
    <div class="min-w-0 flex flex-col" :class="layout === 'row' ? 'flex-1 items-start' : 'items-center'">
      <h2 v-if="layout === 'row'" class="m-0 text-base font-extrabold text-ink" data-testid="invite-panel-title">{{ title || t('group.panelTitle') }}</h2>
      <p class="m-0 text-sm text-text-primary" :class="layout === 'row' ? 'mt-1' : 'mt-3'" data-testid="invite-panel-hint">{{ hint || t('group.panelHint') }}</p>
      <p v-if="note" class="m-0 mt-1 text-xs text-text-secondary" data-testid="invite-panel-note">{{ note }}</p>
      <button type="button" class="min-h-[44px] px-5 rounded-none border bg-surface text-sm font-semibold disabled:opacity-40" :class="[accent === 'ip' ? 'border-primary text-primary' : 'border-scope-private text-scope-private', layout === 'row' ? 'mt-3' : 'mt-4']" :disabled="!url" data-testid="invite-panel-copy" @click="copy">{{ t('group.panelCopy') }}</button>
    </div>
  </section>
</template>
