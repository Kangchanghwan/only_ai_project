<script setup>
/**
 * 기기 목록의 한 행. DeviceList(같은 네트워크 / 다른 네트워크 묶음)와 폰의 연결 카드가 함께 쓴다.
 * 오른쪽 끝 자리: "1:1" → (진행 중) "확인 중 · n초" 칩. 진행 중에는 행 아래에 전체 너비 확장 패널
 * (질문 + 그림 4장 + "같아요" + 취소)이 펼쳐진다.
 */
import { computed, ref, watch, inject, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from './AnimalAvatar.vue'
import DeviceTypeIcon from './icons/DeviceTypeIcon.vue'
import { isValidIdentity, identityName, deviceAndBrowser, formatRelativeTime } from '../utils/identity'
import { useSharedNow } from '../composables/useSharedNow'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'
import { sasImages } from '../utils/sasImages'
import PairSasTiles from './PairSasTiles.vue'

const { t, locale } = useI18n()

const props = defineProps({
  device: { type: Object, required: true },
  isMe: { type: Boolean, default: false },
  /** 넓은 화면 왼쪽 패널이면 "1:1", 아니면 "1:1 연결" */
  wide: { type: Boolean, default: false },
  /** 다시 뽑기 쿨다운 중 */
  cooling: { type: Boolean, default: false }
})
const emit = defineEmits(['reroll'])

const pair = inject(PAIR_CONTEXT_KEY, null)
const st = computed(() => pair?.states?.value?.[props.device.socketId] || null)
const legacyLabel = (d) => `${d.browser} · ${d.os}`
const pairName = computed(() => (isValidIdentity(props.device.identity) ? identityName(props.device.identity, t) : legacyLabel(props.device)))

const { now: tick, acquireNow } = useSharedNow()
let releaseClock = null
const pending = computed(() => !!pair && st.value?.state === 'pending')
watch(pending, (on) => {
  releaseClock?.()
  releaseClock = on ? acquireNow() : null
}, { immediate: true })
onBeforeUnmount(() => { releaseClock?.(); releaseClock = null })
const seconds = computed(() => {
  const at = st.value?.expiresAt
  return at ? Math.max(0, Math.ceil((at - tick.value) / 1000)) : null
})

const images = computed(() => sasImages(st.value?.sas))
const tilesReady = ref(false)
const sasReady = computed(() => images.value.length === 4 && tilesReady.value)
const isPending = computed(() => !!pair && st.value?.state === 'pending')
const confirmed = computed(() => !!st.value?.confirmed)
/** QR로 보낸 요청: 그림 비교가 없고 PC 수락만 기다린다 */
const viaQr = computed(() => !!st.value?.viaQr)

/** 연결이 잠시 끊겨 복구를 기다리는 기기 */
const isAway = computed(() => !props.isMe && props.device.away === true)

const joinedText = computed(() => {
  const d = props.device
  if (!d.joinedAt) return ''
  return t('identity.joinedAgo', { time: formatRelativeTime(d.joinedAt, locale?.value ?? 'en') })
})
</script>

<template>
  <li class="flex flex-col min-w-0 border-b border-border py-2 last:border-b-0" data-testid="device-row">
    <div class="flex items-center gap-3 min-w-0" data-testid="device-row-header">
      <AnimalAvatar v-if="isValidIdentity(device.identity)" :identity="device.identity" size="md" />
      <span v-else class="inline-flex items-center justify-center w-10 h-10 rounded-none bg-tint text-ink shrink-0"><DeviceTypeIcon :type="device.deviceType" /></span>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-sm font-semibold truncate">
            {{ isValidIdentity(device.identity) ? identityName(device.identity, t) : legacyLabel(device) }}
          </span>
          <span v-if="isMe" class="text-[11px] font-extrabold px-1.5 py-0.5 rounded-[2px] bg-ink text-on-ink shrink-0" data-testid="me-badge">{{ t('identity.me') }}</span>
        </div>
        <div v-if="isValidIdentity(device.identity)" class="text-xs text-text-secondary truncate">{{ deviceAndBrowser(device, t) }}</div>
        <div v-if="isAway" class="text-xs text-text-secondary" role="status" data-testid="device-row-away">{{ t('identity.away') }}</div>
        <div v-else-if="joinedText && !isPending" class="text-xs text-text-secondary">{{ joinedText }}</div>
      </div>

      <template v-if="pair && !isMe">
        <span
          v-if="isPending"
          class="shrink-0 inline-flex items-center whitespace-nowrap text-xs font-semibold px-2.5 py-1 rounded-[2px] bg-scope-private/10 text-scope-private"
          role="status"
          data-testid="pair-pending-text"
        >{{ confirmed ? t('pair.peerChecking') : t('pair.checking') }}<template v-if="seconds !== null"> · {{ t('pair.pendingSeconds', { n: seconds }) }}</template></span>
        <button
          v-else-if="st?.state === 'connecting'"
          type="button"
          class="shrink-0 -my-2 min-h-[44px] px-3 text-xs font-semibold rounded-none border border-border text-text-secondary"
          disabled
          data-testid="pair-connecting-button"
        >{{ t('pair.connecting') }}</button>
        <button
          v-else-if="st?.state === 'paired'"
          type="button"
          class="shrink-0 -my-2 min-h-[44px] px-3 text-xs font-semibold rounded-none bg-scope-private text-on-accent"
          :aria-label="t('pair.openRoom', { name: pairName })"
          data-testid="pair-open-button"
          @click="pair.open(st.roomId)"
        >{{ t('pair.paired') }}</button>
        <button
          v-else
          type="button"
          class="shrink-0 -my-2 min-h-[44px] min-w-[44px] px-3 text-xs font-semibold rounded-none border border-scope-private text-scope-private"
          :title="t('pair.openWith', { name: pairName })"
          :aria-label="t('pair.openWith', { name: pairName })"
          data-testid="pair-invite-button"
          @click="pair.invite(device)"
        >{{ wide ? t('pair.buttonShort') : t('pair.button') }}</button>
      </template>
      <button
        v-if="isMe && isValidIdentity(device.identity)"
        type="button"
        class="shrink-0 -my-2 inline-flex items-center justify-center w-11 h-11 text-base text-ink rounded-none border border-border hover:bg-tint disabled:opacity-50 disabled:cursor-not-allowed"
        :disabled="cooling"
        :title="t('identity.rerollTitle')"
        :aria-label="t('identity.rerollTitle')"
        data-testid="reroll-button"
        @click="emit('reroll')"
      >
        <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
        <span class="sr-only">{{ t('identity.reroll') }}</span>
      </button>
    </div>

    <div
      v-if="isPending && !isMe"
      class="mt-2 rounded-none border border-scope-private/50 bg-scope-private/5 p-2 flex flex-col gap-2"
      data-testid="pair-pending-panel"
    >
      <p v-if="viaQr" class="m-0 text-sm font-semibold" role="status" data-testid="pair-qr-waiting">{{ t('qrLink.waiting') }}</p>
      <template v-else>
        <p class="m-0 text-sm font-semibold">{{ t('pair.confirm.askSame') }}</p>
        <PairSasTiles :images="images" :size="wide ? 'md' : 'lg'" @ready-change="tilesReady = $event" />
      </template>
      <!-- QR 요청: 그림 확인 버튼 없이 아래 '취소' 줄만 -->
      <template v-if="viaQr"></template>
      <p
        v-else-if="confirmed"
        class="m-0 min-h-[44px] flex items-center justify-center text-sm font-semibold text-scope-private text-center"
        role="status"
        data-testid="pair-confirmed-text"
      >{{ t('pair.confirm.doneWaitingAccept') }}</p>
      <div v-else-if="wide" class="flex flex-col">
        <button
          type="button"
          class="w-full min-h-[44px] rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-40 disabled:grayscale disabled:cursor-not-allowed"
          :disabled="!sasReady"
          :aria-disabled="!sasReady"
          :aria-label="t('pair.confirm.sameInline', { name: pairName })"
          data-testid="pair-same-inline"
          @click="pair.confirm(st.sessionId)"
        >{{ t('pair.confirm.same') }}</button>
      </div>
      <div v-else class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="min-h-[44px] rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold disabled:opacity-50"
          :disabled="!st.sessionId"
          data-testid="pair-cancel-button"
          @click="pair.cancel(st.sessionId)"
        >{{ t('pair.cancel') }}</button>
        <button
          type="button"
          class="min-h-[44px] rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-40 disabled:grayscale disabled:cursor-not-allowed"
          :disabled="!sasReady"
          :aria-disabled="!sasReady"
          :aria-label="t('pair.confirm.sameInline', { name: pairName })"
          data-testid="pair-same-inline"
          @click="pair.confirm(st.sessionId)"
        >{{ t('pair.confirm.same') }}</button>
      </div>
      <div v-if="wide || confirmed || viaQr" class="flex items-center justify-between gap-2">
        <span class="text-xs text-text-secondary">{{ t('pair.acceptNote') }}</span>
        <button
          type="button"
          class="shrink-0 inline-flex items-center min-h-[44px] -my-3 px-2 text-xs text-text-secondary underline disabled:opacity-50"
          :disabled="!st.sessionId"
          data-testid="pair-cancel-button"
          @click="pair.cancel(st.sessionId)"
        >{{ t('pair.cancel') }}</button>
      </div>
    </div>
  </li>
</template>
