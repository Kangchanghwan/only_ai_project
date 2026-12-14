<script setup>
import ChevronIcon from '../icons/ChevronIcon.vue'
import { roomDisplayName } from '../../utils/roomDisplayName'
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'
import RoomAvatars from './RoomAvatars.vue'
import WifiIcon from '../icons/WifiIcon.vue'
import GlobeIcon from '../icons/GlobeIcon.vue'
import { privateRoomIdOfScope, scopeForPrivateRoom } from '../../composables/room/useShareScope'
import { isValidIdentity, identityName } from '../../utils/identity'
import { isGroupRoomId } from '../../utils/groupRoom'
import { useLockState } from '../../composables/items/useLockState'
import { useUnreadStore } from '../../stores/unread'

const { t } = useI18n()
const lockState = useLockState()

const props = defineProps({
  scope: {
    type: String,
    default: 'ip'
  },
  /** 1:1 비공개 방 목록 [{roomId, peer}]. 비어 있으면 기존 2탭 그대로 */
  privateRooms: {
    type: Array,
    default: () => []
  },
  /** 방금 연결된 방 id: 해당 탭을 한 번 강조한다 */
  highlightRoomId: {
    type: String,
    default: null
  },
  /** 새 방 버튼을 보인다: 방이 없으면 세 번째 칸에 "+ 새 방 만들기", 있으면 오른쪽에 "+ 새 방" */
  groupCreate: {
    type: Boolean,
    default: false
  },
  /** 방마다 나를 뺀 구성원 { [roomId]: [{identity}] } (그룹 방 탭 앞 아바타) */
  roomMembers: {
    type: Object,
    default: () => ({})
  }
})

const emit = defineEmits(['select', 'group-create', 'rooms-open'])

const activeRoomId = computed(() => privateRoomIdOfScope(props.scope))

const peerName = (room) => (isValidIdentity(room.peer?.identity) ? identityName(room.peer.identity, t) : t('pair.unknownDevice'))
// 그룹 방(prv-g-…)은 같은 목록에 넣되 이름과 아이콘만 다르다
const isGroup = (room) => isGroupRoomId(room?.roomId)
const roomLabel = (room) => roomDisplayName(props.privateRooms, room.roomId, t('group.unnamed'), peerName) || t('group.unnamed')

const unread = useUnreadStore()
const rooms = computed(() => props.privateRooms)
// 방 2개 이상: "내 방 N ▾" 칸 (방 안이면 현재 방 이름). 지금 방이 아닌 다른 방에 새 항목이 있으면 점
const activeRoom = computed(() => rooms.value.find((r) => r.roomId === activeRoomId.value) || null)
const manyLabel = computed(() => (activeRoom.value ? roomLabel(activeRoom.value) : t('shareScope.myRooms', { n: rooms.value.length })))
const otherUnread = computed(() => rooms.value.some((r) => r.roomId !== activeRoomId.value && unread.countFor(r.roomId) > 0))

const tablist = ref(null)
const selectedIndex = computed(() => (props.scope === 'ip' ? 0 : props.scope === 'global' ? 1 : activeRoom.value ? 2 : 0))
const tabIndexOf = (i) => (i === selectedIndex.value ? 0 : -1)

function onTabKeydown(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const els = Array.from(tablist.value?.querySelectorAll('[role="tab"]') ?? [])
  if (!els.length) return
  const cur = els.indexOf(e.target.closest?.('[role="tab"]'))
  if (cur < 0) return
  let next
  if (e.key === 'ArrowRight') next = cur + 1
  else if (e.key === 'ArrowLeft') next = cur - 1
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = els.length - 1
  else return
  e.preventDefault()
  next = (next + els.length) % els.length
  els[next].focus()
  els[next].click()
}

// 탭 줄은 바(--color-bar-bg) 위: 글자 13px, 선택 탭은 굵은 글자 + 3px 밑줄 + 옅은 바탕 (방 탭은 파랑 밑줄)
const TAB = 'shrink-0 min-h-[44px] max-w-[15rem] inline-flex items-center gap-2 px-4 rounded-none bg-transparent border-0 border-b-[3px] whitespace-nowrap text-[13px] cursor-pointer hover:bg-[var(--color-bar-hover)]'
const tabClass = (active, room = false) => [TAB, active
  ? (room ? 'text-[var(--color-bar-text)] font-extrabold border-[var(--color-bar-room)] bg-[var(--color-bar-tab-fill)]' : 'text-[var(--color-bar-text)] font-extrabold border-[var(--color-bar-tab-sel)] bg-[var(--color-bar-tab-fill)]')
  : 'text-[var(--color-bar-dim)] font-semibold border-transparent']
const NEW_BTN = 'shrink-0 self-center min-h-[36px] touch-manipulation inline-flex items-center px-3 rounded-none bg-transparent border border-[var(--color-bar-new-border)] text-[var(--color-bar-text)] text-[13px] font-semibold whitespace-nowrap cursor-pointer hover:bg-[var(--color-bar-hover)]'
</script>

<template>
  <div class="flex items-stretch min-w-0 w-full" data-testid="scope-tabs">
    <div
      ref="tablist"
      role="tablist"
      :aria-label="t('shareScope.label')"
      class="flex min-w-0 flex-initial"
      data-testid="scope-tablist"
      @keydown="onTabKeydown"
    >
      <button
        type="button"
        role="tab"
        :class="tabClass(scope === 'ip')"
        :aria-selected="scope === 'ip'"
        :tabindex="tabIndexOf(0)"
        :title="t('shareScope.ipDescription')"
        data-testid="scope-option-ip"
        @click="emit('select', 'ip')"
      ><svg v-if="lockState.isLocked('ip')" class="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="scope-lock-ip"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg><span v-if="lockState.isLocked('ip')" class="sr-only">{{ t('lock.chipOn') }}</span><WifiIcon data-testid="scope-icon-ip" /><span class="truncate">{{ t('shareScope.ip') }}</span></button>
      <button
        type="button"
        role="tab"
        :class="tabClass(scope === 'global')"
        :aria-selected="scope === 'global'"
        :tabindex="tabIndexOf(1)"
        :title="t('shareScope.globalDescription')"
        data-testid="scope-option-global"
        @click="emit('select', 'global')"
      >
        <svg v-if="lockState.isLocked('global')" class="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="scope-lock-global"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg><span v-if="lockState.isLocked('global')" class="sr-only">{{ t('lock.chipOn') }}</span>
        <GlobeIcon class="text-[var(--color-bar-green)]" data-testid="scope-icon-global" />
        <span class="truncate">{{ t('shareScope.global') }}</span>
      </button>

      <!-- 세 번째 칸: 방 0개 = 새 방 만들기, 1개 = 그 방 탭, 2개 이상 = "내 방 N ▾" -->
      <button
        v-if="rooms.length === 0 && groupCreate"
        type="button"
        :class="[NEW_BTN, 'ml-3']"
        :aria-label="t('group.create')"
        data-testid="group-create"
        @click="emit('group-create')"
      >{{ t('shareScope.newRoomFull') }}</button>
      <button
        v-else-if="rooms.length === 1"
        type="button"
        role="tab"
        :class="tabClass(activeRoomId === rooms[0].roomId, true)"
        :aria-selected="activeRoomId === rooms[0].roomId"
        :tabindex="tabIndexOf(2)"
        :title="roomLabel(rooms[0])"
        data-testid="private-tab-option"
        @click="emit('select', scopeForPrivateRoom(rooms[0].roomId))"
      >
        <span v-if="!isGroup(rooms[0])" class="shrink-0 w-2 h-2 bg-[var(--color-bar-room)]" aria-hidden="true" data-testid="scope-mark-private"></span>
        <RoomAvatars v-if="isGroup(rooms[0])" :members="roomMembers[rooms[0].roomId] || []" size="xs" data-testid="group-tab-avatars" />
        <PairPeerAvatar v-else :device="rooms[0].peer" size="sm" />
        <span class="truncate" :data-testid="isGroup(rooms[0]) ? 'group-tab-name' : undefined">{{ roomLabel(rooms[0]) }}</span>
        <span v-if="highlightRoomId === rooms[0].roomId" class="shrink-0 w-2 h-2 rounded-full bg-[var(--color-bar-room)]" data-testid="tab-highlight" aria-hidden="true"></span>
      </button>
      <button
        v-else-if="rooms.length >= 2"
        type="button"
        role="tab"
        :class="tabClass(!!activeRoom, true)"
        :aria-selected="!!activeRoom"
        :tabindex="tabIndexOf(2)"
        aria-haspopup="dialog"
        :title="t('roomList.title')"
        data-testid="room-list-open"
        @click="emit('rooms-open')"
      >
        <span class="truncate" data-testid="room-list-open-label">{{ manyLabel }}</span>
        <ChevronIcon dir="down" :size="16" />
        <span v-if="otherUnread" class="shrink-0 w-[7px] h-[7px] rounded-full bg-primary" data-testid="room-list-dot" aria-hidden="true"></span>
        <span v-if="otherUnread" class="sr-only">{{ t('mobile.navNewItems') }}</span>
      </button>
    </div>
    <button
      v-if="groupCreate && rooms.length > 0"
      type="button"
      :class="[NEW_BTN, 'ml-auto']"
      :aria-label="t('group.create')"
      data-testid="room-new-short"
      @click="emit('group-create')"
    >{{ t('shareScope.newRoomShort') }}</button>
  </div>
</template>
