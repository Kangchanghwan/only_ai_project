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
const isGlobalMode = computed(() => props.mode === 'global')
const { text: globalText } = useScopeAccent(() => 'global')
const emit = defineEmits(['close'])
useOverlay('phone-connect', { open: () => props.open, onClose: () => emit('close'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다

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
        <h2 id="phone-connect-title" class="text-base font-semibold m-0">{{ isGlobalMode ? t('globalQr.open') : t('roomQr.inviteCard') }}</h2>
        <WakeQrPanel
          class="mt-4"
          size="large"
          :qr-url="isGlobalMode ? GLOBAL_TAB_QR_URL : (qrUrl || EMPTY_STATE_QR_URL)"
          :line1="isGlobalMode ? t('globalQr.line1') : t('room.emptyState.qrLine')"
          :line2="isGlobalMode ? t('globalQr.line2') : t('roomQr.line2Ip')"
          :line2-class="isGlobalMode ? globalText + ' font-semibold' : undefined"
        />
        <OtherNetworkList v-if="!isGlobalMode" class="mt-4" mode="pair" inline-confirm :devices="otherNetwork" :more="otherMore" />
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
