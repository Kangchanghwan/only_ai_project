<script setup>
/**
 * 모바일 연결된 기기 창의 한 줄(다른 기기). 연결 버튼의 상태·동작은 DeviceCard와 같은 PAIR_CONTEXT_KEY·i18n 키를 쓴다.
 */
import { computed, inject, watch, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from '../AnimalAvatar.vue'
import PairSasTiles from '../PairSasTiles.vue'
import { sasImages } from '../../utils/sasImages'
import { isValidIdentity, identityName, deviceAndBrowser } from '../../utils/identity'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { useSharedNow } from '../../composables/useSharedNow'

const { t } = useI18n()
const props = defineProps({
  device: { type: Object, required: true },
  /** 비공개 방 안에서는 연결 버튼을 숨긴다(데스크톱 DeviceCards와 같음) */
  pairable: { type: Boolean, default: true },
  /** 내 기기 카드: 코랄 2px 테두리 + '나' 표시, 연결 버튼 없음 */
  isMe: { type: Boolean, default: false },
  /** 내 줄: 이름 아래 둘째 줄(다시 뽑기 안내·대기 사유)과 오른쪽 다시 뽑기 버튼 */
  meHint: { type: String, default: '' },
  rerollDisabled: { type: Boolean, default: false }
})
const emit = defineEmits(['reroll'])
const pair = inject(PAIR_CONTEXT_KEY, null)
const st = computed(() => pair?.states?.value?.[props.device.socketId] || null)
const valid = computed(() => isValidIdentity(props.device.identity))
const name = computed(() => (valid.value ? identityName(props.device.identity, t) : `${props.device.browser} · ${props.device.os}`))
const sub = computed(() => (valid.value ? deviceAndBrowser(props.device, t) : ''))
const incoming = computed(() => {
  if (props.isMe || !pair?.incoming) return null
  const s = pair.incoming.value
  const id = s?.peer?.socketId
  return s && id && id === props.device.socketId ? s : null
})
const stateName = computed(() => st.value?.state || null)
const canPair = computed(() => !!pair && props.pairable && !props.isMe)
const showBottom = computed(() => canPair.value || !!incoming.value)

const { now: tick, acquireNow } = useSharedNow()
let release = null
const pending = computed(() => stateName.value === 'pending')
watch(pending, (on) => { release?.(); release = on ? acquireNow() : null }, { immediate: true })
onBeforeUnmount(() => release?.())
const seconds = computed(() => {
  const at = st.value?.expiresAt
  return at ? Math.max(0, Math.ceil((at - (tick?.value ?? Date.now())) / 1000)) : null
})
// 보낸 쪽 그림 확인: 상대가 수락해 그림이 오면 이 줄 아래에 그림 4장과 '같아요'를 보여 준다 (옛 DeviceRow와 같은 흐름)
const images = computed(() => sasImages(st.value?.sas))
const tilesReady = ref(false)
const sasReady = computed(() => images.value.length === 4 && tilesReady.value)
const confirmed = computed(() => !!st.value?.confirmed)
const viaQr = computed(() => !!st.value?.viaQr)
const showPanel = computed(() => !props.isMe && stateName.value === 'pending' && !incoming.value && (images.value.length > 0 || confirmed.value || viaQr.value))
const BTN = 'min-h-[44px] w-full min-w-0 inline-flex items-center justify-center rounded-none text-xs leading-none whitespace-nowrap'
</script>

<template>
  <li class="list-none m-0 flex flex-wrap items-center gap-3 p-2 bg-surface rounded-none relative" :class="isMe ? 'border-2 border-primary' : 'border border-border'" :data-me="isMe ? 'true' : undefined" data-testid="device-row">
    <AnimalAvatar v-if="valid" :identity="device.identity" size="md" />
    <span v-else class="w-10 h-10 bg-tint shrink-0" aria-hidden="true"></span>
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="text-sm font-extrabold text-ink truncate" data-testid="chip-name">{{ name }}</span>
        <span v-if="isMe" class="shrink-0 px-1 text-[10px] leading-4 font-extrabold bg-primary text-on-accent" data-testid="me-label">{{ t('identity.me') }}</span>
      </div>
      <div v-if="!isMe && stateName === 'pending' && !incoming && !showPanel" class="text-xs font-bold text-scope-private truncate" role="status" data-testid="chip-waiting">{{ t('mobile.waitingAccept') }}</div>
      <div v-else-if="isMe && meHint" class="text-xs text-text-secondary truncate" data-testid="reroll-hint">{{ meHint }}</div>
      <div v-else class="text-xs text-text-secondary truncate" data-testid="chip-sub">{{ sub }}</div>
    </div>
    <div v-if="isMe && meHint" class="shrink-0 w-[104px]" data-testid="chip-actions">
      <button type="button" :class="[BTN, 'border-[1.5px] border-ink text-ink bg-transparent font-extrabold disabled:opacity-50']" :disabled="rerollDisabled" :title="t('identity.rerollTitle')" data-testid="settings-reroll" @click="emit('reroll')">{{ t('identity.reroll') }}</button>
    </div>
    <div v-if="!isMe && showBottom" class="shrink-0 w-[104px]" data-testid="chip-actions">
      <span v-if="incoming" :class="[BTN, 'bg-scope-private text-on-accent font-bold truncate']" role="status" data-testid="card-incoming">{{ t('pair.request.title') }}</span>
      <!-- 확인 중 + 취소를 한 버튼으로: 연결 버튼과 같은 자리·크기라 카드 높이가 변하지 않는다 -->
      <button
        v-else-if="stateName === 'pending'"
        type="button"
        :class="[BTN, 'border border-border text-text-secondary bg-transparent font-semibold']"
        :disabled="!st?.sessionId"
        :aria-label="t('mobile.cancelPairAria', { n: seconds ?? 0 })"
        data-testid="card-cancel"
        @click="st?.sessionId && pair.cancel(st.sessionId)"
      >{{ t('pair.cancel') }}<template v-if="seconds !== null">&nbsp;({{ t('pair.pendingSeconds', { n: seconds }) }})</template></button>
      <button v-else-if="stateName === 'connecting'" type="button" :class="[BTN, 'border border-border text-text-secondary font-semibold']" disabled data-testid="pair-connecting-button">{{ t('pair.connecting') }}</button>
      <button v-else-if="stateName === 'paired'" type="button" :class="[BTN, 'bg-scope-private text-on-accent font-bold border-0']" :aria-label="t('pair.openRoom', { name })" data-testid="pair-open-button" @click="pair.open(st.roomId)">{{ t('pair.paired') }}</button>
      <button v-else type="button" :class="[BTN, 'border-[1.5px] border-ink text-ink bg-transparent font-extrabold']" :title="t('pair.openWith', { name })" :aria-label="t('mobile.pairAria', { name })" data-testid="pair-invite-button" @click="pair.invite(device)">{{ t('mobile.pairOneToOne') }}</button>
    </div>
    <div v-if="showPanel" class="basis-full flex flex-col gap-2 border border-scope-private/50 bg-scope-private/5 p-2" data-testid="pair-pending-panel">
      <p v-if="viaQr" class="m-0 text-sm font-semibold" role="status" data-testid="pair-qr-waiting">{{ t('qrLink.waiting') }}</p>
      <template v-else>
        <p class="m-0 text-sm font-semibold">{{ t('pair.confirm.askSame') }}</p>
        <PairSasTiles :images="images" size="lg" @ready-change="tilesReady = $event" />
        <p v-if="confirmed" class="m-0 min-h-[44px] flex items-center justify-center text-sm font-semibold text-scope-private text-center" role="status" data-testid="pair-confirmed-text">{{ t('pair.confirm.doneWaitingAccept') }}</p>
        <button v-else type="button" class="w-full min-h-[44px] rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed" :disabled="!sasReady" :aria-disabled="!sasReady" :aria-label="t('pair.confirm.sameInline', { name })" data-testid="pair-same-inline" @click="pair.confirm(st.sessionId)">{{ t('pair.confirm.same') }}</button>
      </template>
    </div>
  </li>
</template>
