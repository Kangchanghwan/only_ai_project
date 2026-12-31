<script setup>
import { ref, computed, watch } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import { scopeForPrivateRoom } from '../../composables/room/useShareScope'
import { roomDisplayName } from '../../utils/roomDisplayName'
import { isValidIdentity, identityName } from '../../utils/identity'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  fileCount: {
    type: Number,
    default: 0
  },
  hasText: {
    type: Boolean,
    default: false
  },
  /** 보내려는 파일 이름들. 무엇을 보내는지 보고 고르게 한다 */
  fileNames: {
    type: Array,
    default: () => []
  },
  /** 함께 보내는 글 (한 줄만 보인다) */
  text: {
    type: String,
    default: ''
  },
  /** 내가 들어가 있는 1:1·그룹 방 [{roomId, peer, name, status}]. 나간 방은 빼고 보인다 */
  privateRooms: {
    type: Array,
    default: () => []
  },
  /** 시트를 열 때 미리 골라 둘 범위 (지금 보던 탭). 없으면 ip */
  initialScope: {
    type: String,
    default: 'ip'
  }
})

const emit = defineEmits(['confirm', 'cancel'])
useOverlay('share-confirm', { open: () => props.isOpen, onClose: () => emit('cancel'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다

const { t } = useI18n()

const localScope = ref('ip')

const rooms = computed(() => props.privateRooms.filter((r) => r && r.status !== 'left'))
const peerName = (room) => (isValidIdentity(room.peer?.identity) ? identityName(room.peer.identity, t) : t('pair.unknownDevice'))
const roomLabel = (room) => roomDisplayName(rooms.value, room.roomId, t('group.unnamed'), peerName)
const roomScope = (room) => scopeForPrivateRoom(room.roomId)
const isRoomScope = (s) => rooms.value.some((r) => roomScope(r) === s)

/** 보낼 곳 한 줄: 이름·설명·고른 표시 색 */
const options = computed(() => [
  { scope: 'ip', label: t('shareScope.ip'), hint: t('shareScope.ipDescription'), on: [ipBorder.value, ipBgSoft10.value] },
  { scope: 'global', label: t('shareScope.global'), hint: t('shareScope.globalDescription'), on: [globalBorder.value, globalBgSoft10.value] },
  ...rooms.value.map((room) => ({ scope: roomScope(room), roomId: room.roomId, label: roomLabel(room), on: [prvBorder.value, prvBgSoft10.value] }))
])
/** 열 때 골라 둔 곳. 방이 많아도 밀어 내리지 않고 보이게 맨 위에 둔다 (고르는 동안 순서는 그대로다) */
const firstScope = ref('ip')
const ordered = computed(() => [
  ...options.value.filter((o) => o.scope === firstScope.value),
  ...options.value.filter((o) => o.scope !== firstScope.value)
])
const selectedLabel = computed(() => options.value.find((o) => o.scope === localScope.value)?.label || '')

const SHOWN_NAMES = 3
const shownNames = computed(() => props.fileNames.slice(0, SHOWN_NAMES))
const moreNames = computed(() => props.fileNames.length - shownNames.value.length)

// 시트가 열릴 때마다 지금 보던 방(1:1·그룹)이면 그 방을, 아니면 안전한 기본값(ip)을 고른다.
// 전체 공유는 공개 범위라 미리 고르지 않는다.
watch(() => props.isOpen, (isOpen) => {
  if (isOpen) {
    localScope.value = isRoomScope(props.initialScope) ? props.initialScope : 'ip'
    firstScope.value = localScope.value
  }
}, { immediate: true })

const {
  border: ipBorder,
  bgSoft10: ipBgSoft10,
  bg: ipBg
} = useScopeAccent(() => 'ip')

const {
  border: globalBorder,
  bgSoft10: globalBgSoft10,
  bg: globalBg
} = useScopeAccent(() => 'global')

const {
  border: prvBorder,
  bgSoft10: prvBgSoft10,
  bg: prvBg
} = useScopeAccent(() => 'prv:x')

const confirmBg = computed(() => {
  if (localScope.value === 'global') return globalBg.value
  if (localScope.value === 'ip') return ipBg.value
  return prvBg.value
})

const title = computed(() => {
  if (props.fileCount > 0 && props.hasText) {
    return t('shareTargetConfirm.titleFilesAndText', { count: props.fileCount })
  }
  if (props.fileCount > 0) {
    return t('shareTargetConfirm.titleFiles', { count: props.fileCount })
  }
  return t('shareTargetConfirm.titleText')
})

function handleConfirm() {
  emit('confirm', localScope.value)
}

function handleCancel() {
  emit('cancel')
}
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div
        v-if="isOpen"
        class="share-confirm-sheet fixed inset-0 bg-black/70 z-50 flex items-end"
        @click="handleCancel"
      >
        <div
          class="w-full bg-surface rounded-none p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          @click.stop
        >
          <div class="mx-auto mb-3 h-1 w-8 rounded-none bg-border"></div>
          <p class="mb-1 text-sm font-semibold text-text-primary">{{ title }}</p>
          <ul v-if="shownNames.length || text" class="share-contents mb-3 space-y-0.5 text-xs text-text-secondary">
            <li v-for="(name, i) in shownNames" :key="i" class="truncate">{{ name }}</li>
            <li v-if="moreNames > 0">+{{ moreNames }}</li>
            <li v-if="text" class="truncate">{{ text }}</li>
          </ul>

          <div class="mb-4 mt-3 space-y-2 max-h-[45vh] overflow-y-auto">
            <button
              v-for="o in ordered"
              :key="o.scope"
              type="button"
              class="w-full min-h-[44px] rounded-none border px-3 py-2.5 text-left transition-colors"
              :class="[o.roomId && 'share-room-option', localScope === o.scope ? o.on : 'border-border']"
              :data-room-id="o.roomId"
              :data-scope="o.scope"
              :aria-pressed="localScope === o.scope"
              @click="localScope = o.scope"
            >
              <span class="block text-sm font-medium text-text-primary">{{ o.label }}</span>
              <span v-if="o.hint" class="block text-xs text-text-secondary">{{ o.hint }}</span>
            </button>
          </div>

          <div class="flex gap-2">
            <button
              type="button"
              class="shrink-0 min-h-[44px] rounded-none border-2 border-ink bg-surface px-5 py-2.5 text-sm font-bold text-ink"
              @click="handleCancel"
            >
              {{ t('shareTargetConfirm.cancel') }}
            </button>
            <button
              type="button"
              class="share-confirm-send flex-1 min-w-0 min-h-[44px] rounded-none px-3 py-2.5 text-sm font-semibold text-on-accent break-words"
              :class="confirmBg"
              @click="handleConfirm"
            >
              {{ t('shareTargetConfirm.sendTo', { name: selectedLabel }) }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.2s ease;
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-active > div,
.sheet-leave-active > div {
  transition: transform 0.2s ease;
}

.sheet-enter-from > div,
.sheet-leave-to > div {
  transform: translateY(100%);
}
</style>
