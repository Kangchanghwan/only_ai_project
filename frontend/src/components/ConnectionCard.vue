<script setup>
/**
 * 연결 카드. "다른 기기 N대" + 접속 기기 카드(나 포함)가 항상 보인다.
 * 넓은 화면(wide): 같은 DeviceList를 왼쪽 패널에 항상 펼쳐 보여준다.
 * 어느 쪽이든 기기 데이터(devices)는 하나이고, 목록은 한 번에 한 곳에만 마운트된다(포커스/다이얼로그 중복 없음).
 */
import { computed, inject, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceCards from './DeviceCards.vue'
import DeviceList from './DeviceList.vue'
import DeviceRow from './DeviceRow.vue'
import { countOtherDevices, isMeDevice, sortDevices } from '../utils/devices'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'
import { isPrivateScope } from '../composables/useShareScope'
import QRCode from '../utils/lazyQrcode.js'
import { trackEvent } from '../utils/analytics'
import { markAlone, onEmptyStateView, onIpConnected } from '../utils/activationMetrics'
import { isMobileUa } from '../services/p2pProbe'
import { isIOS } from '../composables/usePWAInstall'
import { IOS_SHORTCUT_GUIDE, IOS_SHORTCUT_FILE_LINK } from '../utils/iosShortcut'

import { EMPTY_STATE_QR_URL } from '../utils/emptyState'
import { readDeviceHint, saveDeviceHint } from '../utils/layoutHint'
// 끝의 '/'는 필수: Safari(및 일부 Chrome)는 한글 최상위 도메인만 치면 검색어로 처리한다. '/'를 붙이면 주소로 연다.
const PING_ADDRESS = '핑.한국/'
const SITE_ADDRESS = 'clipboardapp.org'
// iOS는 PWA 공유 대상(Web Share Target)을 지원하지 않는다. 공유 메뉴로 보내려면 iOS 단축어(quick-send API)를 쓴다.
const VIEW_FLAG = 'cs_empty_state_view'
const JOINED_FLAG = 'cs_peer_joined'

const { t, locale } = useI18n()

const props = defineProps({
  devices: { type: Array, default: () => [] },
  mySocketId: { type: String, default: null },
  myIdentity: { type: Object, default: null },
  rerollAvailableAt: { type: Number, default: 0 },
  scope: { type: String, default: 'ip' },
  wide: { type: Boolean, default: false },
  /** 전체 공유 방에만 있는 기기 (같은 네트워크 목록 아래 "다른 네트워크 기기 n대") */
  otherNetworkDevices: { type: Array, default: () => [] },
  /** 전체 공유 방의 기기 목록이 아직 오지 않았다 ("다른 네트워크 기기" 묶음이 있을지 아직 모른다) */
  otherNetworkPending: { type: Boolean, default: false },
  /** 전체 공유 방이 기준 인원을 넘어 목록에 안 보이는 다른 네트워크 기기 수 (0이면 화면 변화 없음) */
  otherNetworkMore: { type: Number, default: 0 },
  /** 빈 화면 QR에 담을 주소 (QR 연결 회차가 있으면 #/qc?..., 없으면 고정 주소) */
  qrUrl: { type: String, default: EMPTY_STATE_QR_URL },
  /** QR을 찍고 찾아 낸 다른 네트워크의 PC: 묶음 맨 위에 둔다 (전체 공유 목록에 없어도 보인다) */
  pinnedDevice: { type: Object, default: null }
})
const emit = defineEmits(['reroll', 'hint-copied', 'group-create', 'code-enter', 'go-find', 'invite-phone'])

const pair = inject(PAIR_CONTEXT_KEY, null)

const otherCount = computed(() => countOtherDevices(props.devices, props.mySocketId, props.myIdentity))

// 휴대폰 초대 입구: 같은 네트워크는 다른 기기가 있을 때만, 전체 공유는 항상
const showInvite = computed(() => (props.scope === 'ip' && otherCount.value > 0) || props.scope === 'global')

// ── 다른 기기가 없을 때 연결 안내 (같은 네트워크 방 한정) ──
const isMobile = isMobileUa()
const showEmpty = computed(() => props.scope === 'ip' && props.devices.length > 0 && otherCount.value === 0)
const isKo = computed(() => locale.value === 'ko')
const isIos = isIOS()
// 한국어는 설명이 있는 사용법 절로, 그 외 언어는 단축어 추가 링크로 바로 보낸다 (영어 사용법 페이지가 없음)
const iosShortcutHref = computed(() => (isKo.value ? IOS_SHORTCUT_GUIDE : IOS_SHORTCUT_FILE_LINK))
function onIosShortcutClick() {
  safeTrack('ios_shortcut_click', { locale: locale.value })
}
const qrDataUrl = ref('')
function flagGet(k) { try { return sessionStorage.getItem(k) === '1' } catch { return false } }
function flagSet(k) { try { sessionStorage.setItem(k, '1') } catch { /* 무시 */ } }
function safeTrack(name, params) { try { trackEvent(name, params) } catch { /* 측정 실패는 화면에 영향 없음 */ } }

let emptySince = null
let viewTimer = null
let viewSent = flagGet(VIEW_FLAG)
let sawEmpty = false
function clearViewTimer() { if (viewTimer) { clearTimeout(viewTimer); viewTimer = null } }

const qrValue = ref('')
async function makeQr() {
  const value = props.qrUrl || EMPTY_STATE_QR_URL
  if (qrDataUrl.value && qrValue.value === value) return
  try {
    const url = await QRCode.toDataURL(value, { width: 420, margin: 2, errorCorrectionLevel: 'L', color: { dark: '#000000', light: '#ffffff' } })
    if ((props.qrUrl || EMPTY_STATE_QR_URL) !== value) return // 그사이 회차가 바뀌었다
    qrDataUrl.value = url
    qrValue.value = value
  } catch { /* QR 실패 시 텍스트 안내만 보인다 */ }
}
watch(() => props.qrUrl, () => { if (showEmpty.value) makeQr() })

watch(showEmpty, (now, before) => {
  if (now) {
    sawEmpty = true
    if (emptySince === null) emptySince = Date.now()
    markAlone()
    makeQr()
    if (!viewSent && !viewTimer) {
      viewTimer = setTimeout(() => {
        viewTimer = null
        if (viewSent || flagGet(VIEW_FLAG)) return
        viewSent = true
        flagSet(VIEW_FLAG)
        safeTrack('empty_state_view', { is_mobile: isMobile, locale: locale.value })
        onEmptyStateView()
      }, 3000)
    }
  } else {
    clearViewTimer()
  }
}, { immediate: true })

// 같은 네트워크 방에서 다른 기기가 0 → 1 이상이 된 첫 순간 (처음부터 있었으면 보내지 않는다)
watch(otherCount, (n, prev) => {
  if (props.scope !== 'ip') return
  if (prev === 0 && n >= 1 && sawEmpty && emptySince !== null && !flagGet(JOINED_FLAG)) {
    flagSet(JOINED_FLAG)
    safeTrack('peer_joined', {
      wait_sec: Math.max(0, Math.round((Date.now() - emptySince) / 1000)),
      had_empty_state: viewSent,
      is_mobile: isMobile
    })
  }
})
// 같은 네트워크 탭에 다른 기기가 1대 이상 (처음부터 있었던 경우 포함): connected_any
watch([otherCount, () => props.scope], ([n, sc]) => {
  if (sc === 'ip' && n >= 1) onIpConnected()
}, { immediate: true })
onBeforeUnmount(clearViewTimer)

async function copyHint(target) {
  const text = target === 'ping' ? PING_ADDRESS : SITE_ADDRESS
  safeTrack('empty_hint_copy', { target: target === 'ping' ? 'ping' : 'clipboardapp', is_mobile: isMobile })
  try {
    await navigator.clipboard.writeText(text)
    emit('hint-copied', text)
  } catch { /* 복사 실패는 무시 */ }
}

// 수락 대기 중인 기기는 카드 아래에서 그림 확인 패널(DeviceRow)을 펼친다
const others = computed(() => props.devices.filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity)))
const stateOf = (d) => pair?.states?.value?.[d.socketId] || null
const narrowPair = computed(() => !props.wide && !!pair && !isPrivateScope(props.scope))
const pendingDevices = computed(() => (narrowPair.value ? others.value.filter((d) => stateOf(d)?.state === 'pending') : []))

// 다른 네트워크 기기: 카드 아래 접힌 묶음 (같은 네트워크 방에서만, 1:1 연결이 가능할 때만)
const otherOpenManual = ref(false)
function toggleOtherNetwork() {
  otherOpenManual.value = !otherOpenManual.value
  if (otherOpenManual.value) safeTrack('other_network_open', { scope: props.scope })
}
// 빈 화면의 '다른 방법' 접이식 (그림으로 들어가기·주소 안내)
const moreWaysOpen = ref(false)
const otherList = computed(() => {
  if (props.wide || props.scope !== 'ip' || !pair) return []
  const list = sortDevices(props.otherNetworkDevices, props.mySocketId, props.myIdentity).filter((d) => !isMeDevice(d, props.mySocketId, props.myIdentity))
  const pin = props.pinnedDevice
  if (!pin?.socketId) return list
  const found = list.find((d) => d.socketId === pin.socketId)
  return [found || pin, ...list.filter((d) => d.socketId !== pin.socketId)]
})
// 기준 인원 초과 시 '기기 찾기' 링크 (묶음과 같은 조건에서만)
const showOtherMore = computed(() => !props.wide && props.scope === 'ip' && !!pair && props.otherNetworkMore > 0)
// 내가 보낸 1:1 요청이 진행 중인 기기가 묶음 안에 있으면 접어 둘 수 없다 (그림 확인 패널이 가려지지 않게)
const otherBusy = computed(() => otherList.value.some((d) => { const st = stateOf(d)?.state; return st === 'pending' || st === 'connecting' }))
const otherOpen = computed(() => otherOpenManual.value || otherBusy.value)

// ── 지난번 배치 기억: 서버 연결 전 자리 표시를 지난번과 같은 크기로 잡아 아래 입력 상자·목록이 움직이지 않게 한다 ──
const isPrerender = typeof window !== 'undefined' && !!window.__PRERENDER__
const emptyStateEl = ref(null)
/** 기기 목록이 아직 없거나, 같은 네트워크 목록만 먼저 오고 전체 공유 목록을 기다리는 동안 쓴다 (다 오면 실제 블록이 자리를 잡는다) */
const layoutHint = computed(() => (!props.wide && (props.devices.length === 0 || props.otherNetworkPending) ? readDeviceHint(props.scope) : null))
const placeholderCards = computed(() => layoutHint.value?.cards || 1)
watch(
  [() => props.devices.length, () => otherList.value.length, showEmpty, qrDataUrl, () => props.scope, () => props.otherNetworkPending],
  async () => {
    // 전체 공유 목록을 기다리는 동안에는 저장하지 않는다 (묶음이 없다고 잘못 기억하지 않도록)
    if (isPrerender || props.wide || props.devices.length === 0 || props.otherNetworkPending) return
    const scope = props.scope
    await nextTick()
    if (scope !== props.scope || props.devices.length === 0 || props.otherNetworkPending) return
    const soloHeight = showEmpty.value ? Math.round(emptyStateEl.value?.getBoundingClientRect?.().height || 0) : 0
    saveDeviceHint(scope, { cards: props.devices.length, otherNet: otherList.value.length > 0, soloHeight })
  },
  { flush: 'post' }
)
</script>

<template>
  <div role="group" class="connection-card bg-transparent border-0 rounded-none p-0 min-w-0" :aria-label="t('room.connectedDevices')" data-testid="connection-card">
    <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap min-w-0 mb-2" data-testid="cards-header">
      <p class="text-sm text-text-secondary m-0 min-w-0" data-testid="other-count" aria-live="polite">
        <span class="whitespace-nowrap text-[15px] sm:text-[17px] font-extrabold tracking-[-0.02em] text-ink">{{ t('room.otherDevices', { count: otherCount }) }}</span>
        <span v-if="otherCount === 0"> · {{ t('room.waiting') }}</span>
      </p>
      <p v-if="scope === 'ip'" class="m-0 min-w-0 text-[11px] sm:text-xs text-text-secondary" data-testid="ip-notice">{{ t('identity.ipNotice') }}</p>
      <!-- 넓은 화면: 카드 격자 칸을 쓰지 않도록 제목 줄 오른쪽 끝에 둔다 (좁은 화면은 카드 줄의 점선 타일) -->
      <button
        v-if="!wide && showInvite"
        type="button"
        class="hidden sm:inline-flex ml-auto self-center items-center gap-1.5 min-h-[36px] px-3 rounded-none border-[1.5px] border-dashed border-ink bg-transparent text-ink hover:bg-tint text-xs font-semibold cursor-pointer"
        data-testid="invite-phone-button"
        @click="emit('invite-phone', scope)"
      >
        <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" /><path d="M11 18h2" /></svg>
        {{ scope === 'global' ? t('globalQr.open') : t('roomQr.inviteCard') }}
      </button>
    </div>
    <DeviceCards
      v-if="!wide && devices.length > 0"
      :devices="devices"
      :my-socket-id="mySocketId"
      :my-identity="myIdentity"
      :scope="scope"
      :reroll-available-at="rerollAvailableAt"
      :invite-card="showInvite"
      @reroll="emit('reroll')"
      @invite-phone="emit('invite-phone', scope)"
    />
    <!-- 서버 연결 전 자리표시: 실제 카드와 같은 높이(85px)·같은 격자로 자리를 잡아 아래 입력 상자가 밀리지 않게 한다.
         지난번 카드 수를 기억하고 있으면 그만큼 그린다 (넓은 화면은 실제와 같이 두 줄까지: 85 + 6 + 85 = 176px) -->
    <div v-else-if="!wide" class="relative min-w-0" aria-hidden="true" data-testid="device-cards-placeholder">
      <ul class="list-none m-0 p-0 flex flex-nowrap gap-[6px] overflow-hidden sm:grid sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:max-h-[176px] items-stretch">
        <li v-for="i in placeholderCards" :key="i" class="flex-[0_0_146px] sm:flex-auto h-[85px] border border-border bg-tint list-none m-0" data-testid="device-card-placeholder"></li>
      </ul>
    </div>
    <!-- 지난번에 있던 블록의 자리: 혼자일 때 안내, 다른 네트워크 기기 묶음 (연결되면 실제 블록으로 바뀐다) -->
    <div
      v-if="layoutHint && layoutHint.soloHeight > 0 && devices.length === 0"
      class="mt-3 border-t border-border"
      :style="{ height: layoutHint.soloHeight + 'px' }"
      aria-hidden="true"
      data-testid="empty-state-placeholder"
    ></div>
    <div v-if="showEmpty" ref="emptyStateEl" class="mt-3 pt-3.5 border-t border-border flex flex-col items-center gap-1.5 text-center" data-testid="empty-state">
      <!-- QR은 PC와 폰 모두에서 보인다 (폰끼리 연결할 때 상대 폰이 이 화면을 찍는다) -->
      <img v-if="qrDataUrl" :src="qrDataUrl" :data-qr-value="qrValue" width="140" height="140" alt="QR" class="block mb-1 rounded-none bg-white border border-border" data-testid="empty-state-qr" />
      <!-- QR을 만드는 동안에도 같은 크기의 자리를 잡아 둔다 (QR이 뒤늦게 끼어들어 아래가 밀리지 않게) -->
      <div v-else class="mb-1 w-[140px] h-[140px] rounded-none bg-tint border border-border" aria-hidden="true" data-testid="empty-state-qr-placeholder"></div>
      <p class="m-0 text-sm font-bold text-ink" data-testid="empty-state-line1">{{ t('room.emptyState.qrLine') }}</p>
      <div class="mt-1.5 flex flex-wrap justify-center gap-1.5" data-testid="empty-state-actions">
        <button
          v-if="pair"
          type="button"
          class="h-8 px-3 rounded-none border border-ink bg-surface text-ink hover:bg-tint text-xs font-bold whitespace-nowrap"
          :title="t('group.emptyCta')"
          data-testid="empty-state-group-create"
          @click="emit('group-create')"
        >{{ t('code.addCreateTitle') }}</button>
        <button
          type="button"
          class="h-8 px-3 rounded-none border border-border bg-surface text-ink hover:bg-tint text-xs font-bold whitespace-nowrap"
          :aria-expanded="moreWaysOpen"
          data-testid="empty-state-more-ways"
          @click="moreWaysOpen = !moreWaysOpen"
        >{{ t('room.emptyState.moreWays') }} {{ moreWaysOpen ? '▴' : '▾' }}</button>
      </div>
      <div v-if="moreWaysOpen" class="flex flex-col items-center gap-1.5" data-testid="empty-state-more-ways-panel">
        <button
          v-if="pair"
          type="button"
          class="h-8 px-3 rounded-none border border-border bg-surface text-ink hover:bg-tint text-xs font-bold whitespace-nowrap"
          data-testid="empty-state-code-enter"
          @click="emit('code-enter')"
        >{{ t('code.enter') }}</button>
      <i18n-t v-if="!isMobile && isKo" keypath="room.emptyState.pingLine" tag="p" class="m-0 text-xs text-text-secondary" data-testid="empty-state-ping">
        <template #ping>
          <button type="button" class="font-bold text-ink bg-transparent border-0 p-0 cursor-pointer" data-testid="empty-state-copy-ping" @click="copyHint('ping')">{{ PING_ADDRESS }}</button>
        </template>
      </i18n-t>
      <!-- 폰에서는 PC가 QR을 찍을 수 없으므로 PC에서 열 주소를 함께 알려 준다 -->
      <i18n-t v-if="isMobile" keypath="room.emptyState.mobile" tag="p" class="m-0 text-xs text-text-secondary" data-testid="empty-state-mobile">
        <template #site>
          <button type="button" class="font-bold text-ink bg-transparent border-0 p-0 cursor-pointer" data-testid="empty-state-copy-site" @click="copyHint('clipboardapp')">{{ SITE_ADDRESS }}</button>
        </template>
        <template #ping>
          <button type="button" class="font-bold text-ink bg-transparent border-0 p-0 cursor-pointer" data-testid="empty-state-copy-ping" @click="copyHint('ping')">{{ PING_ADDRESS }}</button>
        </template>
      </i18n-t>
      <a
        v-if="isIos"
        :href="iosShortcutHref"
        class="text-xs text-text-secondary underline underline-offset-2"
        data-testid="empty-state-ios-shortcut"
        @click="onIosShortcutClick"
      >{{ t('room.emptyState.iosShortcut') }}</a>
      </div>
    </div>
    <ul v-if="pendingDevices.length > 0" class="mt-3 pt-3 border-t border-border flex flex-col gap-2 list-none p-0 m-0" data-testid="pair-pending-rows">
      <DeviceRow v-for="d in pendingDevices" :key="d.socketId" :device="d" />
    </ul>
    <div v-if="otherList.length > 0 || showOtherMore" class="mt-2" data-testid="other-network-group">
      <div class="flex flex-wrap items-center gap-x-1 text-[11px] sm:text-xs text-text-secondary" data-testid="other-network-row">
        <template v-if="otherList.length > 0">
          <span>{{ t('pair.otherNetworkLine', { n: otherList.length }) }}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            class="min-h-[44px] -my-3 p-0 text-[11px] sm:text-xs text-text-secondary underline underline-offset-2 bg-transparent border-0 cursor-pointer"
            :aria-expanded="otherOpen"
            data-testid="other-network-toggle"
            @click="toggleOtherNetwork"
          >{{ otherOpen ? t('pair.otherNetworkHide') : t('pair.otherNetworkShow') }}</button>
        </template>
        <template v-if="showOtherMore">
          <span v-if="otherList.length > 0" aria-hidden="true">·</span>
          <button
            type="button"
            class="min-h-[44px] -my-3 p-0 text-[11px] sm:text-xs text-text-secondary underline underline-offset-2 bg-transparent border-0 text-left cursor-pointer"
            data-testid="roster-go-find"
            @click="emit('go-find')"
          >{{ t('roster.findTitle') }}</button>
        </template>
      </div>
      <ul v-if="otherOpen" class="mt-3 flex flex-col gap-2 list-none p-0" data-testid="other-network-list">
        <DeviceRow v-for="device in otherList" :key="device.socketId" :device="device" />
      </ul>
    </div>
    <!-- "다른 네트워크 기기" 묶음 자리: 지난번에 있었고 아직 목록이 오지 않았을 때 (같은 네트워크 목록이 먼저 와도 유지해 한 프레임 접혔다 펴지지 않게) -->
    <div v-else-if="layoutHint && layoutHint.otherNet" class="mt-2" aria-hidden="true" data-testid="other-network-placeholder">
      <div class="min-h-[20px]"></div>
    </div>
    <div v-if="wide && devices.length > 0" class="mt-3 pt-3 border-t border-border" data-testid="device-panel">
      <DeviceList
        :devices="devices"
        :my-socket-id="mySocketId"
        :my-identity="myIdentity"
        :scope="scope"
        :wide="true"
        :other-network-devices="otherNetworkDevices"
        :reroll-available-at="rerollAvailableAt"
        @reroll="emit('reroll')"
      />
    </div>
  </div>
</template>
