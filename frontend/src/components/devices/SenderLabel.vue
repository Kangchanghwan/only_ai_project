<script setup>
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from './AnimalAvatar.vue'
import { identityName, formatRelativeTime } from '../../utils/identity'
import { senderState } from '../../utils/sender'
import { SENDER_CONTEXT_KEY } from '../../utils/senderContext'

const { t, locale } = useI18n()

const props = defineProps({
  /** 서버가 붙인 보낸 사람 {socketId, identity, deviceLabel, browser}. 없으면 아무것도 그리지 않는다 */
  sender: { type: Object, default: null },
  /** 업로드/공유 시각 (ISO 문자열 또는 epoch ms). 없으면 시간 생략 */
  time: { type: [String, Number], default: null },
  /** 내가 보낸 파일을 받은 기기 수. 1 이상이면 "나" 자리에 "✓ 받음"을 보여 준다 */
  receivedCount: { type: Number, default: 0 },
  /** true면 긴 이름·시간을 줄바꿈해 다 보여 준다(기본은 한 줄 말줄임) */
  wrap: { type: Boolean, default: false }
})

// RoomScreen이 제공하는 {mySocketId, myIdentity, devices} (ref들을 담은 객체)
const ctx = inject(SENDER_CONTEXT_KEY, null)

const state = computed(() =>
  senderState(props.sender, {
    mySocketId: ctx?.mySocketId?.value,
    myIdentity: ctx?.myIdentity?.value,
    devices: ctx?.devices?.value
  })
)

const label = computed(() => {
  if (state.value === 'me') return t('identity.me')
  return identityName(props.sender.identity, t)
})

const receivedText = computed(() => {
  if (state.value !== 'me' || props.receivedCount < 1) return ''
  return props.receivedCount === 1 ? t('file.received') : t('file.receivedByCount', { count: props.receivedCount })
})

const timeText = computed(() => {
  if (props.time === null || props.time === undefined || props.time === '') return ''
  const ts = typeof props.time === 'number' ? props.time : new Date(props.time).getTime()
  if (!Number.isFinite(ts)) return ''
  return formatRelativeTime(ts, locale?.value ?? 'en')
})
</script>

<template>
  <!-- 좁은 화면에서는 이 표시 대신 뒤의 시간이 먼저 잘린다 -->
  <span
    v-if="receivedText"
    class="inline-flex items-center gap-1 text-xs font-bold text-ink whitespace-nowrap"
    style="flex-shrink: 0"
    data-testid="received-label"
  >
    <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 12.5 10 17.5 19 7" /></svg>
    <span>{{ receivedText }}</span>
  </span>
  <span
    v-else-if="state"
    class="inline-flex items-center gap-1 text-xs text-text-secondary min-w-0 whitespace-nowrap"
    :class="{ 'text-text-secondary/70': state === 'left' }"
    data-testid="sender-label"
    :data-state="state"
  >
    <span class="w-4 h-4 inline-flex shrink-0">
      <AnimalAvatar :identity="sender.identity" :gray="state === 'left'" class="w-4! h-4!" />
    </span>
    <span :class="wrap ? 'break-words min-w-0' : 'truncate'">{{ label }}<template v-if="timeText"> · {{ timeText }}</template></span>
    <span v-if="state === 'left'" class="sr-only">({{ t('identity.senderLeft') }})</span>
  </span>
</template>
