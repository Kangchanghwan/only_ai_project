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
  pairable: { type: Boolean, default: true },
  /** 내 기기 카드: 코랄 2px 테두리 + '나' 표시, 연결 버튼 없음 */
  isMe: { type: Boolean, default: false }
})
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
const BTN = 'min-h-[44px] w-full min-w-0 inline-flex items-center justify-center rounded-none text-xs leading-none whitespace-nowrap'
</script>

<template>
  <div class="shrink-0 w-[84px] flex flex-col items-center gap-1 p-1.5 bg-surface rounded-none relative" :class="isMe ? 'border-2 border-primary' : 'border border-border'" :data-me="isMe ? 'true' : undefined" :title="sub ? `${name} · ${sub}` : name" data-testid="device-chip">
    <AnimalAvatar v-if="valid" :identity="device.identity" class="!w-9 !h-9" />
    <span v-else class="w-9 h-9 bg-tint" aria-hidden="true"></span>
    <span v-if="isMe" class="absolute top-0 left-0 px-1 text-[10px] leading-4 font-extrabold bg-primary text-on-accent" data-testid="me-label">{{ t('identity.me') }}</span>
    <span class="w-full text-center text-xs font-extrabold text-ink truncate" data-testid="chip-name">{{ name }}</span>
    <span class="w-full text-center text-[10px] text-text-secondary truncate" data-testid="chip-sub">{{ sub }}</span>
    <!-- 내 카드는 버튼 자리를 비워 두어 다른 카드와 높이가 같다 -->
    <div v-if="isMe" class="w-full mt-auto min-h-[44px]" aria-hidden="true" data-testid="chip-spacer"></div>
    <div v-else-if="showBottom" class="w-full mt-auto" data-testid="chip-actions">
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
      <button v-else type="button" :class="[BTN, 'border-[1.5px] border-ink text-ink bg-transparent font-extrabold']" :title="t('pair.openWith', { name })" :aria-label="`${t('pair.button')} ${name}`" data-testid="pair-invite-button" @click="pair.invite(device)">{{ t('pair.buttonShort') }}</button>
    </div>
  </div>
</template>
