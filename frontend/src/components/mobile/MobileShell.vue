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
  rerollAvailableAt: { type: Number, default: 0 },
  composeDisabled: { type: Boolean, default: false },
  composeNote: { type: String, default: '' },
  hideComposer: { type: Boolean, default: false },
  prefillText: { type: String, default: '' },
  storageMode: { type: String, default: 'none' }
})
const emit = defineEmits(['select', 'invite-qr', 'create', 'enter-code', 'reroll', 'share-text', 'upload-files'])

const tab = ref('share')
const switcherOpen = ref(false)
const helpOpen = ref(false)
const keyboardOpen = ref(false)

function onSelect(sel) {
  switcherOpen.value = false
  emit('select', sel)
  tab.value = 'share'
}
// 포커스가 빠져도 바로 하단 메뉴를 되살리지 않는다: 공유 버튼을 누르는 사이 입력줄이 밀려 첫 탭이 빗나가는 문제 방지
let blurTimer = null
function onFocusChange(focused) {
  clearTimeout(blurTimer)
  if (focused) keyboardOpen.value = true
  else blurTimer = setTimeout(() => { keyboardOpen.value = false }, 350)
}

// 소프트 키보드: visualViewport가 크게 줄면 열린 것으로 본다 (입력 포커스와 함께 하단 메뉴를 숨긴다)
let vv = null
function onVv() {
  if (!vv) return
  const shrunk = window.innerHeight - vv.height > 120
  if (!shrunk && !document.activeElement?.matches?.('textarea,input')) onFocusChange(false)
  else if (shrunk) keyboardOpen.value = true
}
onMounted(() => {
  vv = typeof window !== 'undefined' ? window.visualViewport : null
  vv?.addEventListener('resize', onVv)
})
onBeforeUnmount(() => { vv?.removeEventListener('resize', onVv); clearTimeout(blurTimer) })
watch(tab, () => { switcherOpen.value = false })
useEscapeClose(() => switcherOpen.value, () => { switcherOpen.value = false })
</script>

<template>
  <div class="mobile-shell fixed inset-0 z-10 flex flex-col bg-surface text-text-primary" data-testid="mobile-shell">
    <!-- 공유 탭: 숨겨도 DOM에는 둔다(v-show) -->
    <section v-show="tab === 'share'" class="flex-1 min-h-0 flex flex-col" data-testid="tab-share">
      <RoomBar :label="roomLabel" :kind="scopeKind" :others="others" :count="deviceCount" @open="switcherOpen = true" />
      <div class="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-3 pb-4" data-testid="mobile-feed">
        <slot name="feed" />
      </div>
      <Composer
        v-if="!hideComposer"
        :scope="scope"
        :disabled="composeDisabled"
        :note="composeNote"
        :prefill="prefillText"
        :storage-mode="storageMode"
        @share-text="emit('share-text', $event)"
        @upload-files="emit('upload-files', $event)"
        @focus-change="onFocusChange"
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
