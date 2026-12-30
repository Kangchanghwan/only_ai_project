<script setup>
/**
 * 1:1 연결 요청 시트 (받는 쪽). 좁은 화면은 하단 시트, 넓은 화면은 가운데 대화상자.
 * v3: 요청이 오는 즉시 그림 4장을 보여 주고, "수락" 한 번이 수락+확인이다(그림이 준비되기 전엔 비활성).
 * 옛 흐름(session.legacy)은 그림이 수락 뒤에 나오므로 수락을 바로 켜고 별도 확인 시트를 쓴다.
 * 한 번에 하나만 보여 준다(대기열은 부모가 첫 요청만 내려준다). 첫 포커스는 "거절", Esc = 거절.
 */
import { ref, watch, nextTick, computed } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import PairSasTiles from '../devices/PairSasTiles.vue'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'
import { sasImages } from '../../utils/sasImages'
import { isValidIdentity, identityName, deviceAndBrowser } from '../../utils/identity'
import { trapTab } from '../../utils/focusTrap'
import CarryPicker from './CarryPicker.vue'

const { t } = useI18n()
const props = defineProps({
  /** pairing 세션 스냅샷 (state === 'incoming') 또는 null */
  session: { type: Object, default: null },
  /** 새 방에 함께 보낼 수 있는 글 (useCarryTexts 의 carryChoices). 비면 목록을 그리지 않는다 */
  carry: { type: Array, default: () => [] },
  /** aria-live 안내 문구 */
  announcement: { type: String, default: '' }
})
const emit = defineEmits(['respond', 'cancel'])
useOverlay('pair-request', { open: () => !!props.session, onClose: () => emit('cancel'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다

const root = ref(null)
const declineBtn = ref(null)

const images = computed(() => sasImages(props.session?.sas))
const waiting = computed(() => props.session?.state === 'waiting-peer-confirm')
const legacy = computed(() => !!props.session?.legacy)
/** QR을 찍은 기기의 요청: QR 증명이 확인돼 그림 비교가 없다. 키가 준비되면 수락할 수 있다 */
const viaQr = computed(() => !!props.session?.viaQr)
const tilesReady = ref(false)
const sasReady = computed(() => images.value.length === 4 && tilesReady.value)
const acceptEnabled = computed(() => legacy.value || (viaQr.value ? !!props.session?.sas : sasReady.value))
const picked = ref([])
watch(() => props.carry, (list) => { picked.value = list.filter((x) => !x.old).map((x) => x.key) }, { immediate: true })
const accept = () => {
  if (!acceptEnabled.value) return
  emit('respond', legacy.value ? { accept: true } : { accept: true, same: true, ...(props.carry.length ? { carry: picked.value } : {}) })
}

const peer = computed(() => props.session?.peer || null)
const name = computed(() => (peer.value && isValidIdentity(peer.value.identity) ? identityName(peer.value.identity, t) : t('pair.unknownDevice')))
const deviceText = computed(() => (peer.value && isValidIdentity(peer.value.identity) ? deviceAndBrowser(peer.value, t) : `${peer.value?.browser ?? ''} · ${peer.value?.os ?? ''}`))

watch(
  () => [props.session?.sessionId, props.session?.state],
  async (id) => {
    if (!id) return
    await nextTick()
    declineBtn.value?.focus()
  },
  { immediate: true, flush: 'post' }
)

const decline = () => (waiting.value ? emit('cancel') : emit('respond', { accept: false }))
function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); decline(); return }
  trapTab(event, root.value)
}
</script>

<template>
  <Teleport to="body">
    <div role="status" aria-live="polite" class="sr-only" data-testid="pair-announce">{{ announcement }}</div>
    <div
      v-if="session"
      class="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      data-testid="pair-request-sheet"
    >
      <div
        ref="root"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pair-request-title"
        class="w-full sm:max-w-sm max-h-full overflow-y-auto bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private p-5"
        @keydown="onKeydown"
      >
        <h2 id="pair-request-title" class="text-base font-semibold m-0">{{ viaQr ? t('qrLink.requestTitle') : t('pair.request.title') }}</h2>
        <div class="mt-4 flex items-center gap-3 min-w-0">
          <PairPeerAvatar :device="peer" />
          <div class="min-w-0 flex-1">
            <div class="text-sm font-semibold truncate" data-testid="pair-request-name">{{ name }}</div>
            <div class="text-xs text-text-secondary truncate">{{ deviceText }}</div>
          </div>
          <span
            class="shrink-0 text-[11px] font-semibold px-2 py-1 rounded-[2px] bg-scope-private/10 text-scope-private"
            data-testid="pair-network-badge"
          >{{ session.sameNetwork ? t('pair.request.sameNetwork') : t('pair.request.otherNetwork') }}</span>
        </div>
        <p v-if="viaQr" class="mt-3 text-sm leading-relaxed m-0" data-testid="pair-qr-body">{{ t('qrLink.requestBody') }}</p>
        <template v-else-if="!legacy">
          <p class="mt-4 text-sm font-semibold m-0 text-center">{{ t('pair.request.compare') }}</p>
          <PairSasTiles class="mt-3" :images="images" size="lg" @ready-change="tilesReady = $event" />
        </template>
        <p v-else class="mt-3 text-xs text-text-secondary leading-relaxed m-0">{{ t('pair.request.body') }}</p>
        <CarryPicker v-if="carry.length && !waiting" v-model="picked" :items="carry" />
        <div v-if="waiting" class="mt-4 text-center">
          <p class="m-0 text-sm font-semibold text-scope-private" role="status" data-testid="pair-waiting">{{ t('pair.confirm.doneWaitingPeer') }}</p>
          <button
            ref="declineBtn"
            type="button"
            class="mt-3 min-h-[44px] px-5 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
            data-testid="pair-wait-cancel"
            @click="emit('cancel')"
          >{{ t('pair.cancel') }}</button>
        </div>
        <div v-if="!waiting" class="mt-4 grid gap-2" :class="carry.length ? 'grid-cols-[2fr_3fr]' : 'grid-cols-2'">
          <button
            ref="declineBtn"
            type="button"
            class="min-h-[44px] px-3 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
            data-testid="pair-decline"
            @click="decline"
          >{{ t('pair.request.decline') }}</button>
          <button
            type="button"
            class="min-h-[44px] px-3 rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-40 disabled:grayscale disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            :disabled="!acceptEnabled"
            :aria-disabled="!acceptEnabled"
            :aria-busy="!acceptEnabled"
            data-testid="pair-accept"
            @click="accept"
          >
            <span v-if="!acceptEnabled" class="inline-block w-4 h-4 rounded-none border-2 border-on-accent border-t-transparent animate-spin" aria-hidden="true" data-testid="pair-accept-spinner"></span>
            {{ picked.length ? t('carry.accept', { n: picked.length }) : t('pair.request.accept') }}
          </button>
        </div>
        <div v-if="!waiting" class="mt-1 flex flex-col items-center">
          <button
            type="button"
            class="min-h-[44px] px-3 text-xs text-text-secondary underline"
            data-testid="pair-block"
            @click="emit('respond', { accept: false, block: true })"
          >{{ t('pair.request.block') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
