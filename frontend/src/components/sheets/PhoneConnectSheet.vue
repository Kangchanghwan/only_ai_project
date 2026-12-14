<script setup>
/**
 * 같은 네트워크 탭 "휴대폰 초대" 시트: WakeQrPanel 하나만 든다. GroupInviteSheet와 같은 껍데기.
 * 좁은 화면은 하단 시트, 넓은 화면은 가운데 대화상자. Esc = 닫기.
 */
import { ref, computed, watch, nextTick } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import { trapTab } from '../../utils/focusTrap'
import { EMPTY_STATE_QR_URL, GLOBAL_TAB_QR_URL } from '../../utils/emptyState'
import { trackEvent } from '../../utils/analytics'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import WakeQrPanel from '../devices/WakeQrPanel.vue'
import OtherNetworkList from '../devices/OtherNetworkList.vue'
import { shareInvite } from '../../utils/shareInvite'
import { useNotification } from '../../composables/ui/useNotification'

import { useRosterPolling } from '../../composables/devices/useRosterPolling'
const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  qrUrl: { type: String, default: '' },
  /** 'ip' = 같은 네트워크 초대, 'global' = 전체 공유 탭으로 사이트 열기 */
  mode: { type: String, default: 'ip', validator: (v) => v === 'ip' || v === 'global' },
  /** 같은 네트워크 모드: 전체 공유 방에는 있고 이 네트워크엔 없는 기기 (QR 아래 "연결 요청" 목록) */
  otherNetwork: { type: Array, default: () => [] },
  otherMore: { type: Number, default: 0 }
})
const inviteRows = computed(() => [
  { title: t('invite.sameWifi'), desc: t('invite.sameWifiDesc') },
  { title: t('invite.otherNet'), desc: t('invite.otherNetDesc') }
])
const isGlobalMode = computed(() => props.mode === 'global')
const { text: globalText } = useScopeAccent(() => 'global')
const emit = defineEmits(['close'])
useOverlay('phone-connect', { open: () => props.open, onClose: () => emit('close'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다

useRosterPolling(() => props.open)
const notification = useNotification()
// 모바일(<640px)만: 시스템 공유창으로 초대 링크 보내기 (취소는 조용히, 없거나 실패하면 복사)
function share() {
  return shareInvite({ url: props.qrUrl || EMPTY_STATE_QR_URL, text: t('invite.shareText'), scope: 'ip', t, notify: notification })
}
const root = ref(null)
const closeBtn = ref(null)

watch(
  () => props.open,
  async (on) => {
    if (!on) return
    if (props.mode === 'global') trackEvent('qr_open', { qr_type: 'global' })
    await nextTick()
    closeBtn.value?.focus()
  },
  { immediate: true, flush: 'post' }
)

function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  trapTab(event, root.value)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      data-testid="phone-connect-sheet"
      @click.self="emit('close')"
    >
      <div
        ref="root"
        role="dialog"
        aria-modal="true"
        aria-labelledby="phone-connect-title"
        class="w-full sm:max-w-sm max-h-[92vh] overflow-y-auto bg-surface text-text-primary rounded-none border-2 border-ink p-5"
        @keydown="onKeydown"
      >
        <h2 id="phone-connect-title" class="text-base font-semibold m-0">{{ isGlobalMode ? t('globalQr.open') : t('roomQr.inviteOther') }}</h2>
        <WakeQrPanel
          class="mt-4"
          size="large"
          :qr-url="isGlobalMode ? GLOBAL_TAB_QR_URL : (qrUrl || EMPTY_STATE_QR_URL)"
          :line1="isGlobalMode ? t('globalQr.line1') : t('room.emptyState.qrLine')"
          :line2="isGlobalMode ? t('globalQr.line2') : t('roomQr.line2Ip')"
          :line2-class="isGlobalMode ? globalText + ' font-semibold' : undefined"
          :hide-lines-on-mobile="!isGlobalMode"
          :rows="isGlobalMode ? [] : inviteRows"
        />
        <div v-if="!isGlobalMode" class="sm:hidden mt-3 flex flex-col gap-2" data-testid="phone-connect-mobile-share">
          <div class="flex flex-col gap-1.5 text-left" data-testid="phone-connect-scan-line">
            <p class="m-0 text-sm font-bold text-ink">{{ t('room.emptyState.qrLine') }}</p>
            <p v-for="(r, i) in inviteRows" :key="i" class="m-0 text-xs text-text-secondary"><b class="font-extrabold text-ink">{{ r.title }}</b><br />{{ r.desc }}</p>
          </div>
          <button type="button" class="min-h-[48px] rounded-none bg-primary text-on-accent text-sm font-extrabold" data-testid="phone-connect-share" @click="share">{{ t('inviteCard.share') }}</button>
        </div>
        <OtherNetworkList v-if="!isGlobalMode" class="mt-4" mode="pair" pair-title inline-confirm :devices="otherNetwork" :more="otherMore" />
        <div class="mt-4 flex justify-end">
          <button
            ref="closeBtn"
            type="button"
            class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
            data-testid="phone-connect-close"
            @click="emit('close')"
          >{{ t('group.close') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
