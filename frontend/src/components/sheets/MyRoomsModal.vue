<script setup>
/**
 * PC "내 방" 모달: 방 목록(현재 방 강조, 종류, 새 항목 점)과 맨 아래 [그림 코드 입력].
 * 오버레이 스택에 올라 뒤로 가기·Esc 로 닫힌다. 방 이름 바꾸기·나가기는 방 띠의 ⋯ 메뉴에 있다.
 */
import { ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOverlay } from '../../composables/ui/useOverlay'
import { trapTab } from '../../utils/focusTrap'
import { useUnreadStore } from '../../stores/unread'
import RoomAvatars from '../room/RoomAvatars.vue'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'

const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  /** useRoomSwitcher.roomRows: [{ roomId, label, isGroup, peer, members, online, connected, current }] */
  rooms: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'select', 'enter-code'])
useOverlay('my-rooms', { open: () => props.open, onClose: () => emit('close'), esc: false })
const unread = useUnreadStore()

const root = ref(null)
const closeBtn = ref(null)
watch(() => props.open, async (v) => { if (v) { await nextTick(); closeBtn.value?.focus() } }, { immediate: true, flush: 'post' })
function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  trapTab(event, root.value)
}
const kind = (r) => (r.isGroup ? (r.connected ? t('group.members', { n: r.online + 1 }) : t('group.alone')) : t('shareScope.roomKindPair'))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4" data-testid="my-rooms-modal" @click.self="emit('close')">
      <div ref="root" role="dialog" aria-modal="true" aria-labelledby="my-rooms-title" class="w-full max-w-md max-h-[85vh] flex flex-col bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private" @keydown="onKeydown">
        <div class="flex items-center gap-2 px-5 pt-4 pb-2">
          <h2 id="my-rooms-title" class="text-base font-semibold m-0 flex-1">{{ t('shareScope.myRoomsModal') }}</h2>
          <button ref="closeBtn" type="button" class="min-h-[44px] px-3 rounded-none text-ink hover:bg-tint text-sm font-bold" data-testid="my-rooms-close" @click="emit('close')">{{ t('group.close') }}</button>
        </div>
        <ul class="list-none m-0 px-3 pb-2 overflow-y-auto flex-1 min-h-0" data-testid="my-rooms-list">
          <li v-for="r in rooms" :key="r.roomId">
            <button
              type="button"
              class="w-full min-h-[56px] flex items-center gap-3 px-2 text-left rounded-none border-0 border-l-4 cursor-pointer hover:bg-tint"
              :class="r.current ? 'border-scope-private bg-scope-private/10' : 'border-transparent bg-transparent'"
              :aria-current="r.current ? 'true' : undefined"
              data-testid="my-rooms-row"
              @click="emit('select', r.roomId)"
            >
              <PairPeerAvatar v-if="!r.isGroup" :device="r.peer" size="sm" />
              <RoomAvatars v-else :members="r.members" size="sm" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm" :class="r.current ? 'font-extrabold' : 'font-semibold'" data-testid="my-rooms-name">{{ r.label }}</span>
                <span class="block text-xs text-text-secondary" data-testid="my-rooms-kind">{{ kind(r) }}</span>
              </span>
              <span v-if="!r.current && unread.countFor(r.roomId) > 0" class="shrink-0 w-[7px] h-[7px] rounded-full bg-primary" data-testid="my-rooms-dot" aria-hidden="true"></span>
            </button>
          </li>
        </ul>
        <div class="px-5 pb-4 pt-3 border-t border-border">
          <button type="button" class="w-full min-h-[44px] rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" data-testid="my-rooms-enter-code" @click="emit('enter-code')">{{ t('mobile.enterCode') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
