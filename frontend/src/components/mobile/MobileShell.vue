<script setup>
/**
 * 모바일(<640px) 앱형 셸. 상태·이벤트는 RoomScreen이 소유하고, 여기는 탭/시트/키보드 상태만 갖는다.
 * 피드(받은·보낸 항목)는 feed 슬롯, 도움말 안의 소개·푸터는 help 슬롯으로 받는다.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import BottomNav from './BottomNav.vue'
import RoomBar from './RoomBar.vue'
import Composer from './Composer.vue'
import DevicesStrip from './DevicesStrip.vue'
import EmptyState from './EmptyState.vue'
import RoomsTab from './RoomsTab.vue'
import SettingsTab from './SettingsTab.vue'
import HelpModal from '../HelpModal.vue'
import { useEscapeClose } from '../../composables/useEscapeClose'

const { t } = useI18n()
const props = defineProps({
  scope: { type: String, default: 'ip' },
  scopeKind: { type: String, default: 'ip' },
  roomLabel: { type: String, default: '' },
  others: { type: Array, default: () => [] },
  deviceCount: { type: Number, default: 1 },
  roomRows: { type: Array, default: () => [] },
  ipCount: { type: Number, default: 0 },
  ipMembers: { type: Array, default: () => [] },
  globalMembers: { type: Array, default: () => [] },
  globalCount: { type: Number, default: 0 },
  pairEnabled: { type: Boolean, default: false },
  myIdentity: { type: Object, default: null },
  /** 내 기기 카드용 { socketId, identity, deviceLabel?, browser? } */
  meDevice: { type: Object, default: null },
  rerollAvailableAt: { type: Number, default: 0 },
  composeDisabled: { type: Boolean, default: false },
  composeNote: { type: String, default: '' },
  /** 이 방에 주고받은 항목이 없고 불러오는 중도 아닐 때 빈 화면을 보인다 */
  showEmpty: { type: Boolean, default: false },
  /** 파일이 있으면 하단 선택 바(DownloadControls)가 떠 있으므로 목록 아래를 비워 둔다 */
  hasFiles: { type: Boolean, default: false },
  hideComposer: { type: Boolean, default: false },
  prefillText: { type: String, default: '' },
  storageMode: { type: String, default: 'none' }
})
const emit = defineEmits(['select', 'invite-qr', 'create', 'enter-code', 'reroll', 'share-text', 'upload-files', 'paste-content'])

const tab = ref('share')
const composerRef = ref(null)
const draft = ref('')

// 기기 띠 접기/펴기: 피드를 40px 넘게 내리면 접고, 8px 아래로 돌아오면 편다(히스테리시스).
// 접으면 피드 영역이 커져 scrollTop이 줄어 바로 다시 펴지는 되돌이를 막으려고, 상태가 바뀐 직후 300ms는 스크롤 판정을 쉬고
// 접어도 스크롤 여유가 남을 때(띠 높이 차이 이상)만 접는다.
const COLLAPSE_AT = 40
const EXPAND_AT = 8
const STRIP_DELTA = 100
const stripCollapsed = ref(false)
let lastTop = 0
let stripLock = false
let stripLockTimer = null
function setStripCollapsed(v) {
  if (stripCollapsed.value === v) return
  stripCollapsed.value = v
  stripLock = true
  clearTimeout(stripLockTimer)
  stripLockTimer = setTimeout(() => { stripLock = false }, 300)
}
function onFeedScroll(e) {
  const el = e.target
  const top = el.scrollTop
  const down = top > lastTop
  lastTop = top
  if (stripLock) return
  if (stripCollapsed.value) {
    if (top < EXPAND_AT) setStripCollapsed(false)
  } else if (top > COLLAPSE_AT && down && el.scrollHeight - el.clientHeight > COLLAPSE_AT + STRIP_DELTA) {
    setStripCollapsed(true)
  }
}
// 전송 성공 시 공유 입력을 여기서 비운다: 빈 화면 입력이 이미 사라진(화면 전환) 뒤에 done이 불려도 지워지도록
function onShareText(payload) {
  const sent = payload.content
  const done = payload.done
  emit('share-text', {
    ...payload,
    done: (ok) => {
      if (ok && draft.value.trim() === sent) draft.value = ''
      done?.(ok)
    }
  })
}
const switcherOpen = ref(false)
const helpOpen = ref(false)
const keyboardOpen = ref(false)

function onSelect(sel) {
  switcherOpen.value = false
  emit('select', sel)
  tab.value = 'share'
}
// 소프트 키보드: 실제로 열렸을 때만 하단 메뉴를 숨긴다(입력 포커스만으로는 숨기지 않는다).
// 기준 높이(baseline) - visualViewport.height > 150px 이면 열린 것으로 본다. 키보드가 없는 환경(데스크톱 좁은 창, 하드웨어 키보드)은 늘 보인다.
const KEYBOARD_MIN_PX = 150
let vv = null
let baseline = 0
function measure() {
  if (!vv) return
  // 키보드가 닫혀 있을 때(뷰포트가 레이아웃 높이와 거의 같을 때)만 기준을 갱신한다
  if (Math.abs(window.innerHeight - vv.height) <= 1 || window.innerHeight > baseline) baseline = Math.max(window.innerHeight, vv.height)
  keyboardOpen.value = Math.max(baseline, window.innerHeight) - vv.height > KEYBOARD_MIN_PX
}
function onOrientation() { baseline = 0; measure() }
onMounted(() => {
  vv = typeof window !== 'undefined' ? window.visualViewport : null
  if (!vv) return
  baseline = window.innerHeight
  vv.addEventListener('resize', measure)
  window.addEventListener('orientationchange', onOrientation)
  measure()
})
onBeforeUnmount(() => {
  vv?.removeEventListener('resize', measure)
  window.removeEventListener('orientationchange', onOrientation)
})
watch(tab, () => { switcherOpen.value = false })
// 방 바꾸기 시트가 열려 있는 동안은 알림 토스트·도착 알림 안내가 시트의 아래 줄을 가려 첫 탭을 가로채지 않게 숨긴다
watch(switcherOpen, (open) => document.body.classList.toggle('ms-sheet-open', open))
onBeforeUnmount(() => { document.body.classList.remove('ms-sheet-open'); clearTimeout(stripLockTimer) })
useEscapeClose(() => switcherOpen.value, () => { switcherOpen.value = false })
</script>

<template>
  <div class="mobile-shell fixed inset-0 z-10 flex flex-col bg-surface text-text-primary" data-testid="mobile-shell">
    <!-- 공유 탭: 숨겨도 DOM에는 둔다(v-show) -->
    <section v-show="tab === 'share'" class="flex-1 min-h-0 flex flex-col" data-testid="tab-share">
      <RoomBar :label="roomLabel" :kind="scopeKind" :count="deviceCount" @open="switcherOpen = true" @help="helpOpen = true" />
      <DevicesStrip :collapsed="stripCollapsed" @expand="setStripCollapsed(false)" :devices="others" :me="meDevice" :pairable="scopeKind !== 'private'" @connect="emit('invite-qr')" />
      <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-3 flex flex-col" :class="hasFiles ? 'pb-28' : 'pb-4'" data-testid="mobile-feed" @scroll.passive="onFeedScroll">
        <slot name="feed" />
        <EmptyState v-if="showEmpty"><slot name="empty" /></EmptyState>
      </div>
      <Composer
        v-if="!hideComposer && !showEmpty"
        ref="composerRef"
        v-model="draft"
        :scope="scope"
        :disabled="composeDisabled"
        :note="composeNote"
        :prefill="prefillText"
        :storage-mode="storageMode"
        @share-text="onShareText"
        @upload-files="emit('upload-files', $event)"
      />
    </section>

    <section v-show="tab === 'rooms'" class="flex-1 min-h-0 overflow-y-auto" data-testid="tab-rooms">
      <RoomsTab
        :rows="roomRows"
        :scope="scope"
        :ip-count="ipCount" :ip-members="ipMembers" :global-members="globalMembers"
        :global-count="globalCount"
        :pair-enabled="pairEnabled"
        @select="onSelect"
        @invite-qr="emit('invite-qr')"
        @create="emit('create')"
        @enter-code="emit('enter-code')"
      />
    </section>

    <section v-show="tab === 'settings'" class="flex-1 min-h-0 overflow-y-auto" data-testid="tab-settings">
      <SettingsTab :my-identity="myIdentity" :reroll-available-at="rerollAvailableAt" @reroll="emit('reroll')" @open-help="helpOpen = true" />
    </section>

    <BottomNav :tab="tab" :hidden="keyboardOpen && tab === 'share'" @change="tab = $event" />

    <!-- 방 바꾸기 시트 -->
    <div v-if="switcherOpen" class="absolute inset-0 z-40 flex flex-col justify-end bg-black/40" data-testid="room-switcher" @click.self="switcherOpen = false">
      <div class="bg-surface rounded-t-2xl max-h-[75%] overflow-y-auto pb-[env(safe-area-inset-bottom)]" role="dialog" aria-modal="true" :aria-label="t('mobile.switchRoom')">
        <RoomsTab compact :rows="roomRows" :scope="scope" :ip-count="ipCount" :ip-members="ipMembers" :global-members="globalMembers" :global-count="globalCount" @select="onSelect" />
      </div>
    </div>

    <HelpModal :is-open="helpOpen" @close="helpOpen = false">
      <slot name="help" />
    </HelpModal>
  </div>
</template>

<style scoped>
/* 하단 고정 선택 바(DownloadControls)가 보내기 입력·하단 메뉴를 가리지 않게 위로 올린다 */
.mobile-shell :deep([data-testid="download-controls"]) {
  bottom: calc(8.5rem + env(safe-area-inset-bottom));
}
</style>

<style>
/* 모바일 셸: 하단에 고정된 알림이 하단 메뉴(설정 탭 등)를 덮어 첫 탭을 가로채지 않도록 메뉴·입력줄 위로 올린다 */
body:has([data-testid="mobile-shell"]) .notification {
  bottom: calc(8rem + env(safe-area-inset-bottom));
  pointer-events: none;
}
body:has([data-testid="mobile-shell"]) .notification button { pointer-events: auto; }
body:has([data-testid="mobile-shell"]) .arrival-prompt { bottom: calc(11rem + env(safe-area-inset-bottom)); }
body.ms-sheet-open .notification,
body.ms-sheet-open .arrival-prompt { visibility: hidden; pointer-events: none; }
</style>
