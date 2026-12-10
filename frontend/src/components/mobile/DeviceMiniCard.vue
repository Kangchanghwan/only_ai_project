<script setup>
/**
 * 모바일 기기 띠의 세로 카드 한 장(다른 기기). 연결 버튼의 상태·동작은 DeviceCard와 같은 PAIR_CONTEXT_KEY·i18n 키를 쓴다.
 */
import { computed, inject, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from '../AnimalAvatar.vue'
import { isValidIdentity, identityName, deviceAndBrowser } from '../../utils/identity'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { useSharedNow } from '../../composables/useSharedNow'

const { t } = useI18n()
const props = defineProps({
  device: { type: Object, required: true },
  /** 비공개 방 안에서는 연결 버튼을 숨긴다(데스크톱 DeviceCards와 같음) */
  pairable: { type: Boolean, default: true }
})
const pair = inject(PAIR_CONTEXT_KEY, null)
const st = computed(() => pair?.states?.value?.[props.device.socketId] || null)
const valid = computed(() => isValidIdentity(props.device.identity))
const name = computed(() => (valid.value ? identityName(props.device.identity, t) : `${props.device.browser} · ${props.device.os}`))
const sub = computed(() => (valid.value ? deviceAndBrowser(props.device, t) : ''))
const incoming = computed(() => {
  if (!pair?.incoming) return null
  const s = pair.incoming.value
  const id = s?.peer?.socketId
  return s && id && id === props.device.socketId ? s : null
})
const stateName = computed(() => st.value?.state || null)
const canPair = computed(() => !!pair && props.pairable)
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
const BTN = 'min-h-[28px] w-full min-w-0 inline-flex items-center justify-center rounded-none text-xs leading-none whitespace-nowrap'
</script>

<template>
  <div class="shrink-0 w-[84px] flex flex-col items-center gap-1 p-1.5 border border-border bg-surface rounded-none" :title="sub ? `${name} · ${sub}` : name" data-testid="device-chip">
    <AnimalAvatar v-if="valid" :identity="device.identity" class="!w-9 !h-9" />
    <span v-else class="w-9 h-9 bg-tint" aria-hidden="true"></span>
    <span class="w-full text-center text-xs font-extrabold text-ink truncate" data-testid="chip-name">{{ name }}</span>
    <span class="w-full text-center text-[10px] text-text-secondary truncate" data-testid="chip-sub">{{ sub }}</span>
    <div v-if="showBottom" class="w-full mt-auto" data-testid="chip-actions">
      <span v-if="incoming" :class="[BTN, 'bg-scope-private text-on-accent font-bold truncate']" role="status" data-testid="card-incoming">{{ t('pair.request.title') }}</span>
      <template v-else-if="stateName === 'pending'">
        <span :class="[BTN, 'text-scope-private bg-scope-private/10 font-semibold truncate']" role="status" data-testid="pair-pending-text">{{ st?.confirmed ? t('pair.peerChecking') : t('pair.checking') }}<template v-if="seconds !== null">&nbsp;{{ seconds }}</template></span>
        <button v-if="st?.sessionId" type="button" :class="[BTN, 'mt-1 border border-border text-text-secondary bg-transparent font-semibold']" data-testid="card-cancel" @click="pair.cancel(st.sessionId)">{{ t('pair.cancel') }}</button>
      </template>
      <button v-else-if="stateName === 'connecting'" type="button" :class="[BTN, 'border border-border text-text-secondary font-semibold']" disabled data-testid="pair-connecting-button">{{ t('pair.connecting') }}</button>
      <button v-else-if="stateName === 'paired'" type="button" :class="[BTN, 'bg-scope-private text-on-accent font-bold border-0']" :aria-label="t('pair.openRoom', { name })" data-testid="pair-open-button" @click="pair.open(st.roomId)">{{ t('pair.paired') }}</button>
      <button v-else type="button" :class="[BTN, 'border-[1.5px] border-ink text-ink bg-transparent font-extrabold']" :title="t('pair.openWith', { name })" :aria-label="`${t('pair.button')} ${name}`" data-testid="pair-invite-button" @click="pair.invite(device)">{{ t('pair.buttonShort') }}</button>
    </div>
  </div>
</template>
