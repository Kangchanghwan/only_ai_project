<script setup>
import ChevronIcon from '../icons/ChevronIcon.vue'
/**
 * 다른 네트워크 기기 목록 (공통 부품). 제목 "다른 네트워크 기기 N대 ▾/▴"(기본 접힘), 항목 = 아바타 + 이름 + 종류 + 최근 접속(최근 순).
 * mode 'pair'  = "연결 요청"(1:1 연결 흐름 PAIR_CONTEXT_KEY 재사용), 요청 뒤 "수락 기다리는 중"
 * mode 'group' = "이 방에 초대"(GROUP_INVITE_CONTEXT_KEY, roomId 필요), 요청 뒤 같은 모양의 "수락 기다리는 중"
 * 데이터는 RoomScreen의 otherNetworkDevices(+otherMore)를 그대로 받는다.
 */
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from './AnimalAvatar.vue'
import PairSasTiles from './PairSasTiles.vue'
import { sasImages } from '../../utils/sasImages'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { GROUP_INVITE_CONTEXT_KEY } from '../../utils/groupInviteContext'
import { isValidIdentity } from '../../utils/identity'
import { deviceDisplayName } from '../../composables/devices/useDevicesPanel'
import { deviceSubline, sortByRecent } from '../../utils/devices'

const { t } = useI18n()
const props = defineProps({
  devices: { type: Array, default: () => [] },
  /** 목록에 안 실린(잘린) 다른 네트워크 기기 수 */
  more: { type: Number, default: 0 },
  mode: { type: String, default: 'pair', validator: (v) => v === 'pair' || v === 'group' },
  /** mode group: 초대할 그룹 방 */
  roomId: { type: String, default: '' },
  open: { type: Boolean, default: false },
  /** mode pair: 연결 요청 뒤 그림 확인(같아요/달라요)을 이 목록 안에서 한다 (기기 목록 창은 맨 위 고정 블록이 하므로 끈다) */
  inlineConfirm: { type: Boolean, default: false },
  /** mode pair: 제목을 "다른 네트워크 기기 N대 (1:1 연결)"로 (같은 네트워크 초대 창) */
  pairTitle: { type: Boolean, default: false }
})
const pair = inject(PAIR_CONTEXT_KEY, null)
const group = inject(GROUP_INVITE_CONTEXT_KEY, null)
const expanded = ref(props.open)

const sorted = computed(() => sortByRecent(props.devices))
const count = computed(() => props.devices.length + props.more)
const enabled = computed(() => (props.mode === 'group' ? !!group && !!props.roomId : !!pair))

const metaOf = (d) => deviceSubline(d, t)
const stateOf = (d) => (props.mode === 'group' ? group?.states?.value?.[d.socketId] : pair?.states?.value?.[d.socketId]) || null

function request(d) {
  if (props.mode === 'group') group?.invite(d, props.roomId)
  else pair?.invite(d)
}
const askConfirm = (d) => {
  const st = stateOf(d)
  return props.inlineConfirm && props.mode === 'pair' && st?.state === 'pending' && !!st.sessionId && !st.viaQr && (st.sas?.length || st.confirmed) ? st : null
}
const readyFor = ref({})
function cancel(st) {
  if (props.mode === 'group') group?.cancel(st.inviteId)
  else if (st?.sessionId) pair?.cancel(st.sessionId)
}
const BTN = 'min-h-[44px] w-full min-w-0 inline-flex items-center justify-center rounded-none text-xs leading-none whitespace-nowrap bg-transparent'
const reqClass = computed(() => (props.mode === 'group' ? 'border-[1.5px] border-scope-private text-scope-private' : 'border-[1.5px] border-ink text-ink font-extrabold'))
</script>

<template>
  <section v-if="count > 0" class="min-w-0" data-testid="other-network-list" :data-mode="mode">
    <button
      type="button"
      class="w-full min-h-[44px] flex items-center gap-2 px-1 bg-transparent border-0 text-left cursor-pointer"
      :aria-expanded="expanded ? 'true' : 'false'"
      data-testid="other-network-toggle"
      @click="expanded = !expanded"
    >
      <span class="flex-1 min-w-0 truncate text-sm font-bold text-ink" data-testid="other-network-title">{{ props.pairTitle && mode === 'pair' ? t('otherNet.titlePair', { n: count }) : t('otherNet.title', { n: count }) }}</span>
      <ChevronIcon class="text-ink" :dir="expanded ? 'up' : 'down'" :size="18" />
    </button>
    <div v-if="expanded" class="mt-1 flex flex-col gap-2" data-testid="other-network-body">
      <ul class="m-0 p-0 flex flex-col gap-2" data-testid="other-network-items">
        <li v-for="d in sorted" :key="d.socketId || d.browser" class="list-none m-0 p-2 bg-surface border border-border rounded-none" data-testid="other-network-item">
          <div class="flex items-center gap-3">
          <AnimalAvatar v-if="isValidIdentity(d.identity)" :identity="d.identity" size="md" />
          <span v-else class="w-10 h-10 bg-tint shrink-0" aria-hidden="true"></span>
          <div class="flex-1 min-w-0">
            <div class="truncate text-sm font-extrabold text-ink" data-testid="other-network-name">{{ deviceDisplayName(d, t) }}</div>
            <div v-if="enabled && stateOf(d)?.state === 'pending'" class="truncate text-xs font-bold text-scope-private" role="status" data-testid="other-network-waiting">{{ t('otherNet.waiting') }}</div>
            <div v-else-if="enabled && stateOf(d)?.state === 'connecting'" class="truncate text-xs font-bold text-text-secondary" role="status" data-testid="other-network-connecting">{{ t('otherNet.connecting') }}</div>
            <div v-else class="truncate text-xs text-text-secondary" data-testid="other-network-meta">{{ metaOf(d) }}</div>
          </div>
          <div v-if="enabled" class="shrink-0 w-[104px]" data-testid="other-network-actions">
            <template v-if="stateOf(d)?.state === 'pending'">
                            <button type="button" :class="[BTN, 'border border-border text-text-secondary font-semibold']" data-testid="other-network-cancel" @click="cancel(stateOf(d))">{{ t('otherNet.cancel') }}</button>
            </template>
            <button v-else-if="stateOf(d)?.state === 'connecting'" type="button" :class="[BTN, 'border border-border text-text-secondary font-semibold']" disabled>{{ t('otherNet.connecting') }}</button>
            <button v-else-if="stateOf(d)?.state === 'paired' && mode === 'pair'" type="button" :class="[BTN, 'bg-scope-private text-on-accent border-0']" data-testid="other-network-open" @click="pair.open(stateOf(d).roomId)">{{ t('otherNet.openRoom') }}</button>
            <button v-else type="button" :class="[BTN, reqClass]" data-testid="other-network-request" @click="request(d)">{{ mode === 'group' ? t('otherNet.inviteGroup') : t('mobile.pairOneToOne') }}</button>
          </div>
          </div>
          <div v-if="askConfirm(d)" class="flex flex-col gap-2 pt-2" data-testid="other-network-confirm">
            <p v-if="askConfirm(d).confirmed" class="m-0 text-sm font-semibold text-scope-private text-center" role="status">{{ t('pair.confirm.doneWaitingAccept') }}</p>
            <template v-else>
              <PairSasTiles :images="sasImages(askConfirm(d).sas)" size="lg" @ready-change="readyFor[d.socketId] = $event" />
              <div class="grid grid-cols-2 gap-2">
                <button type="button" class="min-h-[44px] rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-40" :disabled="!readyFor[d.socketId]" data-testid="other-network-same" @click="pair.confirm(askConfirm(d).sessionId)">{{ t('pair.confirm.same') }}</button>
                <button type="button" class="min-h-[44px] rounded-none border-2 border-ink text-ink text-sm font-bold" data-testid="other-network-not-same" @click="pair.cancel(askConfirm(d).sessionId)">{{ t('mobile.pairNotSame') }}</button>
              </div>
            </template>
          </div>
        </li>
      </ul>
      <p v-if="more > 0" class="m-0 px-1 text-xs text-text-secondary" data-testid="other-network-more">{{ t('otherNet.more', { n: more }) }}</p>
      <p class="m-0 px-1 text-xs text-text-secondary" data-testid="other-network-hint">{{ mode === 'group' ? t('otherNet.groupHint') : t('otherNet.pairHint') }}</p>
    </div>
  </section>
</template>
