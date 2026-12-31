<script setup>
import { lazyComponent } from '../../utils/lazyComponent'
/**
 * 모바일(<640px) 앱형 셸. 상태·이벤트는 RoomScreen이 소유하고, 여기는 탭/시트/키보드 상태만 갖는다.
 * 피드(받은·보낸 항목)는 feed 슬롯, 도움말 안의 소개·푸터는 help 슬롯으로 받는다.
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, provide, toRefs } from 'vue'
import { useRoomViewStore } from '../../stores/roomView'
import { useUnreadStore } from '../../stores/unread'
import { MOBILE_SELECT_KEY } from '../../utils/mobileSelectContext'
import { useI18n } from 'vue-i18n'
import BottomNav from './BottomNav.vue'
import RoomBar from './RoomBar.vue'
import { draftAfterSent } from '../../utils/sentDraft'
import Composer from './Composer.vue'
import DevicesSheet from './DevicesSheet.vue'
import InviteCard from './InviteCard.vue'
import { useEscapeClose } from '../../composables/ui/useEscapeClose'
import EmptyState from './EmptyState.vue'
const RoomsTab = lazyComponent(() => import('./RoomsTab.vue'))
const SettingsTab = lazyComponent(() => import('./SettingsTab.vue'))
import { useShownOnce } from '../../composables/ui/useShownOnce'
import { shouldMountHelpEagerly } from '../../utils/helpMount'
// 사용법 창은 처음 열 때 불러온다(초기 번들 제외). 검색 로봇은 소개·FAQ가 DOM에 있어야 하므로 바로 마운트한다
const HelpModal = lazyComponent(() => import('../sheets/HelpModal.vue'))

const { t } = useI18n()
// 연결·기기·방 상태는 props 대신 방 화면 저장소에서 읽는다 (RoomScreen 컨테이너가 채운다)
const { pairEnabled, myIdentity, rerollAvailableAt, navActiveRoomId, navPending } = toRefs(useRoomViewStore().view)

const props = defineProps({
  scope: { type: String, default: 'ip' },
  scopeKind: { type: String, default: 'ip' },
  roomLabel: { type: String, default: '' },
  others: { type: Array, default: () => [] },
  roomRows: { type: Array, default: () => [] },
  ipCount: { type: Number, default: 0 },
  globalCount: { type: Number, default: 0 },
  /** 연결되기 전 기기 수 대신 보일 말 */
  linkText: { type: String, default: '' },
  /** 내 기기 카드용 { socketId, identity, deviceLabel?, browser? } */
  meDevice: { type: Object, default: null },
  /** 이 방의 전체 항목 수(텍스트 + 파일): 공유 탭 숫자 배지 */
  itemCount: { type: Number, default: 0 },
  composeDisabled: { type: Boolean, default: false },
  composeNote: { type: String, default: '' },
  /** 이 방에 주고받은 항목이 없고 불러오는 중도 아닐 때 빈 화면을 보인다 */
  showEmpty: { type: Boolean, default: false },
  /** 처음 목록을 받는 중(지난번 배치 기억 없음): 빈 방과 같은 자리(입력 카드·초대 카드 자리)를 미리 잡아 로딩 뒤 화면이 움직이지 않게 한다. 빈 방 문구·초대 카드는 보이지 않는다 */
  emptyPending: { type: Boolean, default: false },
  /** 기기 명단이 오기 전인데 지난번에 다른 기기가 있었다: 곧 사라질 초대 카드를 먼저 그리지 않는다(카드가 사라지며 아래가 움직이는 CLS) */
  expectOthers: { type: Boolean, default: false },
  hideComposer: { type: Boolean, default: false },
  prefillText: { type: String, default: '' },
  storageMode: { type: String, default: 'none' },
  /** 초대 입구: 'ip' 같은 네트워크, 'group' 그룹 방, 'none' 1:1·전체 공유(입구 없음), null = 지정 안 함(칩·카드 없이 예전대로) */
  inviteMode: { type: String, default: null },
  /** 기기 창의 다른 네트워크 칸 */
  otherNetwork: { type: Array, default: () => [] },
  otherMore: { type: Number, default: 0 },
  otherRoomId: { type: String, default: '' }
})
const emit = defineEmits(['select', 'invite-qr', 'invite-share', 'create', 'enter-code', 'reroll', 'share-text', 'upload-files', 'paste-content', 'invite-card'])

const tab = ref('share')
const inviteEnabled = computed(() => props.inviteMode === 'ip' || props.inviteMode === 'group')
const alone = computed(() => props.others.length === 0)
const showInviteChip = computed(() => inviteEnabled.value && alone.value)
// 그룹 방은 방 띠에 초대 입구가 있어 카드를 띄우지 않는다(사용자 결정)
const emptyLayout = computed(() => props.showEmpty || props.emptyPending)
// 첫 방문 로딩 중에도 '혼자' 가정으로 초대 카드를 그린다(정적 첫 화면 #mobile-boot 와 같은 모양). 명단이 와서 다른 기기가 있으면 사라진다
const showInviteCard = computed(() => showInviteChip.value && !props.expectOthers && emptyLayout.value && props.inviteMode !== 'group')
// 초대 카드가 공유 탭에 실제로 보이는지 부모에 알린다 (빈 화면 측정 empty_state_view용, 화면 변화 없음)
watch(() => showInviteCard.value && tab.value === 'share', (v) => emit('invite-card', v), { immediate: true })
const otherNetworkTotal = computed(() => props.otherNetwork.length + props.otherMore)
// 하단 내비 배지: 공유 탭 = 지금 보는 방의 새 항목, 방 탭 = 다른 방의 새 항목이나 대기 중인 요청
// 새 항목 수는 저장소(stores/unread.js)가 단일 원천이다
const unreadStore = useUnreadStore()
const shareUnread = computed(() => unreadStore.countFor(navActiveRoomId.value))
const otherRoomsUnread = computed(() => unreadStore.hasOthers(navActiveRoomId.value) || navPending.value)
// 공유 탭을 보고 있으면 그 방은 본 것으로 친다
watch([tab, () => navActiveRoomId.value, shareUnread], () => { if (tab.value === 'share' && shareUnread.value > 0) unreadStore.clear(navActiveRoomId.value) }, { immediate: true })
const composerRef = ref(null)
const draft = ref('')
// 전송 성공 시 공유 입력을 여기서 비운다: 빈 화면 입력이 이미 사라진(화면 전환) 뒤에 done이 불려도 지워지도록
function onShareText(payload) {
  const sent = payload.content
  const done = payload.done
  emit('share-text', {
    ...payload,
    done: (ok) => {
      if (ok) draft.value = draftAfterSent(draft.value, sent)
      done?.(ok)
    }
  })
}
// 파일 선택 모드(FileGallery가 켜고 끈다): 켜지면 헤더 자리에 선택 바, 입력줄은 숨긴다
const selectMode = ref(false)
const selectBarEl = ref(null)
provide(MOBILE_SELECT_KEY, { mode: selectMode, barEl: selectBarEl })
const devicesOpen = ref(false)
const switcherOpen = ref(false)
const helpOpen = ref(false)
// 탭·시트는 처음 보일 때 코드를 불러와 마운트하고(첫 화면 번들 제외), 그 뒤에는 유지한다(v-show 탭 상태·닫힘 애니메이션)
const roomsShown = useShownOnce(() => tab.value === 'rooms')
const settingsShown = useShownOnce(() => tab.value === 'settings')
const helpMounted = ref(shouldMountHelpEagerly())
watch(helpOpen, (open) => { if (open) helpMounted.value = true }, { flush: 'sync' })
const keyboardOpen = ref(false)
// iOS Safari 등 interactive-widget을 모르는 브라우저: 키보드가 열려도 레이아웃 뷰포트는 그대로라 브라우저가 화면을 밀어 올린다.
// 그때는 보이는 높이(visualViewport)로 셸 높이를 줄이고 창 스크롤을 0으로 되돌려, 머리글은 위에 두고 입력줄은 키보드 바로 위에 둔다.
const appH = ref(null)
const feedEl = ref(null)
let savedFeedTop = null

function onSelect(sel) {
  switcherOpen.value = false
  emit('select', sel)
  tab.value = 'share'
}
// 소프트 키보드: 입력칸에 포커스가 있고 뷰포트가 기준 높이보다 150px 넘게 줄었을 때만 하단 메뉴를 숨긴다.
// 포커스가 없을 때는 늘 기준 높이를 현재 값으로 다시 잡는다(창 크기 변경·분할 화면·개발자 도구·에뮬레이션에도 메뉴가 남게).
// 핀치 줌(visualViewport.scale > 1)으로 줄어든 높이는 키보드가 아니다.
const KEYBOARD_MIN_PX = 150
let vv = null
let baseline = 0
function editableFocused() {
  const el = document.activeElement
  if (!el || el === document.body) return false
  const tag = el.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') return !['checkbox', 'radio', 'button', 'submit', 'file', 'range', 'color', 'image', 'reset'].includes((el.type || '').toLowerCase())
  return !!el.isContentEditable
}
function measure() {
  if (!vv) return
  const cur = Math.max(window.innerHeight, vv.height)
  if (vv.scale > 1.01 || !editableFocused()) {
    baseline = cur
    keyboardOpen.value = false
    appH.value = null
    return
  }
  baseline = Math.max(baseline, window.innerHeight)
  keyboardOpen.value = baseline - vv.height > KEYBOARD_MIN_PX
  // 레이아웃 뷰포트가 줄지 않았는데 보이는 높이만 줄었으면(interactive-widget 미지원) 셸 높이를 직접 맞춘다
  appH.value = keyboardOpen.value && vv.height < window.innerHeight - 1 ? Math.round(vv.height) : null
  if (keyboardOpen.value && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0)
}
// 키보드가 열리면 목록의 맨 위(가장 새 항목)가 입력줄 바로 위에 보이게 하고, 닫히면 사용자가 보던 위치로 되돌린다
// 아래로 스크롤해 둔 상태에서 맨 위에 새 항목이 들어오면 늘어난 높이만큼 scrollTop을 같이 올려 보던 줄이 움직이지 않게 한다
let feedMo = null
let lastTopEl = null
let lastListH = 0
function anchorOnTopInsert() {
  const feed = feedEl.value
  const list = feed?.querySelector('[data-testid="unified-list"]')
  if (!list) { lastTopEl = null; return }
  const top = list.firstElementChild
  const h = list.offsetHeight
  const inserted = lastTopEl && top && top !== lastTopEl && lastListH > 0 && h > lastListH
  if (inserted && feed.scrollTop > 8) feed.scrollTop += h - lastListH
  lastTopEl = top
  lastListH = h
}
onMounted(() => {
  if (typeof MutationObserver === 'undefined' || !feedEl.value) return
  anchorOnTopInsert()
  feedMo = new MutationObserver(anchorOnTopInsert)
  feedMo.observe(feedEl.value, { childList: true, subtree: true })
})
onBeforeUnmount(() => feedMo?.disconnect())
function scrollFeedToNewest() {
  const feed = feedEl.value
  if (!feed) return
  const list = feed.querySelector('[data-testid="unified-list"]')
  const delta = list ? list.getBoundingClientRect().top - feed.getBoundingClientRect().top - 4 : -feed.scrollTop
  feed.scrollTop = Math.max(0, feed.scrollTop + delta)
}
watch(keyboardOpen, async (open) => {
  const feed = feedEl.value
  if (!feed) return
  if (open) {
    if (savedFeedTop == null) savedFeedTop = feed.scrollTop
    await nextTick()
    scrollFeedToNewest()
    setTimeout(scrollFeedToNewest, 250) // 키보드 애니메이션으로 높이가 마저 줄어든 뒤 한 번 더
  } else if (savedFeedTop != null) {
    const top = savedFeedTop
    savedFeedTop = null
    await nextTick()
    feed.scrollTop = top
  }
})
function onFocusIn() { measure() }
function onFocusOut() {
  keyboardOpen.value = false
  setTimeout(measure, 0)
}
function onOrientation() { baseline = 0; measure() }
onMounted(() => {
  vv = typeof window !== 'undefined' ? window.visualViewport : null
  if (!vv) return
  baseline = Math.max(window.innerHeight, vv.height)
  vv.addEventListener('resize', measure)
  vv.addEventListener('scroll', measure)
  window.addEventListener('resize', measure)
  window.addEventListener('orientationchange', onOrientation)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  measure()
})
onBeforeUnmount(() => {
  vv?.removeEventListener('resize', measure)
  vv?.removeEventListener('scroll', measure)
  window.removeEventListener('resize', measure)
  window.removeEventListener('orientationchange', onOrientation)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('focusout', onFocusOut)
})
// 그림 코드·알림·1:1 연결처럼 방 탭 밖에서 방이 바뀌면 공유 탭으로 옮겨, 들어간 방의 내용을 바로 보여 준다
watch(() => props.scope, (now, old) => { if (now !== old) { tab.value = 'share'; switcherOpen.value = false } })
// 탭 전환 페이드는 사용자가 탭을 바꾼 뒤에만 쓴다(첫 마운트에 돌면 첫 페인트가 투명해 LCP 자격을 잃는다)
const tabSwitched = ref(false)
watch(tab, () => { tabSwitched.value = true; devicesOpen.value = false; switcherOpen.value = false; selectMode.value = false })
// 시트가 열려 있는 동안 도착 알림 안내는 숨기고, 알림 토스트는 시트 위 화면 상단에 보여 준다
watch(() => devicesOpen.value || switcherOpen.value, (open) => document.body.classList.toggle('ms-sheet-open', open))
useEscapeClose(() => switcherOpen.value, () => { switcherOpen.value = false })
onBeforeUnmount(() => { document.body.classList.remove('ms-sheet-open');  })
</script>

<template>
  <div class="mobile-shell fixed inset-0 z-10 flex flex-col bg-surface text-text-primary" :style="appH ? { height: appH + 'px', bottom: 'auto' } : undefined" data-testid="mobile-shell">
    <!-- 공유 탭: 숨겨도 DOM에는 둔다(v-show) -->
    <section v-show="tab === 'share'" :class="{ 'tab-fade': tabSwitched }" class="flex-1 min-h-0 flex flex-col" data-testid="tab-share">
      <RoomBar :label="roomLabel" :scope-kind="scopeKind" :others="others" :me="meDevice" :invite-chip="showInviteChip" @open="switcherOpen = true" @devices="devicesOpen = true" @invite="emit('invite-qr')" />
      <div ref="feedEl" class="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] px-3 pt-1 flex flex-col" :class="emptyLayout ? 'pb-0' : 'pb-4'" data-testid="mobile-feed">
        <slot name="feed" />
        <EmptyState v-if="emptyLayout">
          <InviteCard v-if="showInviteCard" :mode="inviteMode" :other-count="otherNetworkTotal" @share="inviteMode === 'group' ? emit('invite-qr') : emit('invite-share')" @qr="emit('invite-qr')" @others="devicesOpen = true" />
          <slot name="empty" :open-help="() => { helpOpen = true }" /></EmptyState>
      </div>
      <Composer
        v-if="!hideComposer && !emptyLayout && !selectMode"
        ref="composerRef"
        v-model="draft"
        :scope="scope"
        :disabled="composeDisabled"
        :note="composeNote"
        :note-strong="!!linkText"
        :prefill="prefillText"
        :storage-mode="storageMode"
        @share-text="onShareText"
        @upload-files="emit('upload-files', $event)"
      />
    </section>

    <section v-show="tab === 'rooms'" :class="{ 'tab-fade': tabSwitched }" class="flex-1 min-h-0 overflow-y-auto" data-testid="tab-rooms">
      <RoomsTab
        v-if="roomsShown"
        :rows="roomRows"
        :scope="scope"
        :ip-count="ipCount"
        :global-count="globalCount"
        :link-text="linkText"
        :pair-enabled="pairEnabled"
        @select="onSelect"
        @create="emit('create')"
        @enter-code="emit('enter-code')"
      />
    </section>

    <section v-show="tab === 'settings'" :class="{ 'tab-fade': tabSwitched }" class="flex-1 min-h-0 overflow-y-auto" data-testid="tab-settings">
      <SettingsTab v-if="settingsShown" :my-identity="myIdentity" :reroll-available-at="rerollAvailableAt" @reroll="emit('reroll')" @open-help="helpOpen = true" />
    </section>

    <BottomNav :tab="tab" :share-badge="tab === 'share' ? 0 : shareUnread" :item-count="itemCount" :rooms-dot="tab !== 'rooms' && otherRoomsUnread" :my-identity="myIdentity" :hidden="(keyboardOpen && tab === 'share') || selectMode" @change="tab = $event" />
    <!-- 선택 모드: 하단 내비게이션 자리에 선택 동작 바를 둔다 (위 머리글은 그대로) -->
    <div ref="selectBarEl" :class="selectMode ? 'nav-fade' : 'hidden'" data-testid="selection-bar-slot"></div>

    <!-- 방 바꾸기 시트 -->
    <Transition name="sheet">
    <div v-if="switcherOpen" class="absolute inset-0 z-40 flex flex-col justify-end bg-black/40" data-testid="room-switcher" @click.self="switcherOpen = false">
      <div class="bg-surface rounded-t-2xl max-h-[75%] overflow-y-auto pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" :aria-label="t('mobile.switchRoom')">
        <RoomsTab compact :rows="roomRows" :scope="scope" :ip-count="ipCount" :global-count="globalCount" :link-text="linkText" :pair-enabled="pairEnabled" @select="onSelect" @create="switcherOpen = false; emit('create')" @enter-code="switcherOpen = false; emit('enter-code')" />
      </div>
    </div>
    </Transition>

    <!-- 연결된 기기 창 -->
    <DevicesSheet :open="devicesOpen" :devices="others" :me="meDevice" :pairable="scopeKind !== 'private'" :reroll-available-at="rerollAvailableAt" :can-invite="inviteMode !== 'none'" :other-network="otherNetwork" :other-more="otherMore" :other-mode="inviteMode === 'group' ? 'group' : 'pair'" :other-room-id="inviteMode === 'group' ? otherRoomId : ''" @reroll="emit('reroll')" @close="devicesOpen = false" @connect="devicesOpen = false; emit('invite-qr')" />

    <HelpModal v-if="helpMounted" mobile :is-open="helpOpen" @close="helpOpen = false">
      <slot name="help" />
    </HelpModal>
  </div>
</template>


<style>
/* 모바일 셸: 하단에 고정된 알림이 하단 메뉴(설정 탭 등)를 덮어 첫 탭을 가로채지 않도록 메뉴·입력줄 위로 올린다 */
body:has([data-testid="mobile-shell"]) .notification {
  bottom: calc(8rem + env(safe-area-inset-bottom));
  pointer-events: none;
}
body:has([data-testid="mobile-shell"]) .notification button { pointer-events: auto; }
body:has([data-testid="mobile-shell"]) .arrival-prompt { bottom: calc(11rem + env(safe-area-inset-bottom)); }
/* 시트가 열려 있어도 알림은 시트 위(맨 위 줄)에 보인다. 시트 아래 줄을 가리지 않게 화면 위쪽에 둔다 */
body.ms-sheet-open .notification { top: calc(env(safe-area-inset-top) + 8px); bottom: auto; z-index: 90; }
body.ms-sheet-open .arrival-prompt { visibility: hidden; pointer-events: none; }
</style>
