<script setup>
/**
 * 방 목록 바텀시트: 내 방(아바타·이름·접속 대수), 줄마다 ⋯(이름 바꾸기/나가기), '선택' 모드로 여러 방 나가기,
 * 오래 비어 있는 방 정리, 맨 아래 '새 방 만들기'. 나가기는 확인을 한 번 거친다.
 */
import { ref, computed, watch, nextTick } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import { trapTab } from '../../utils/focusTrap'
import RoomAvatars from '../room/RoomAvatars.vue'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'

const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  /** [{ roomId, label, isGroup, peer, members: [{identity}], online: 나를 뺀 접속 기기 수, connected: 내가 방에 접속해 있는가, current: boolean, stale: 비어 있고 오래됨 }] */
  rooms: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'select', 'rename', 'leave', 'create'])
useOverlay('room-list', { open: () => props.open, onClose: () => emit('close'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다

const root = ref(null)
const closeBtn = ref(null)
const selecting = ref(false)
const picked = ref([])
const menuFor = ref(null)
/** 확인 중인 나가기: { ids: string[], kind: 'one'|'many'|'empty' } | null */
const confirm = ref(null)

const staleRooms = computed(() => props.rooms.filter((r) => r.stale))

watch(
  () => props.open,
  async (v) => {
    if (!v) { selecting.value = false; picked.value = []; menuFor.value = null; confirm.value = null; return }
    await nextTick()
    closeBtn.value?.focus()
  },
  { immediate: true, flush: 'post' }
)
// 방이 사라지면 선택에서도 뺀다
watch(() => props.rooms.map((r) => r.roomId).join('|'), () => {
  const ids = new Set(props.rooms.map((r) => r.roomId))
  picked.value = picked.value.filter((id) => ids.has(id))
  if (menuFor.value && !ids.has(menuFor.value)) menuFor.value = null
})

function toggleSelecting() {
  selecting.value = !selecting.value
  picked.value = []
  menuFor.value = null
  confirm.value = null
}
function onRow(r) {
  emit('select', r.roomId)
}
const statusText = (r) => (r.online > 0 ? t('roomList.online', { n: r.online }) : r.connected ? t('group.alone') : t('roomList.offline'))
function toggleMenu(r) {
  menuFor.value = menuFor.value === r.roomId ? null : r.roomId
  confirm.value = null
}
function askLeaveOne(r) {
  menuFor.value = null
  confirm.value = { ids: [r.roomId], kind: 'one' }
}
function askLeaveMany() {
  if (picked.value.length) confirm.value = { ids: [...picked.value], kind: 'many' }
}
function askCleanup() {
  if (staleRooms.value.length) confirm.value = { ids: staleRooms.value.map((r) => r.roomId), kind: 'empty' }
}
function doLeave() {
  const ids = confirm.value?.ids || []
  confirm.value = null
  picked.value = []
  selecting.value = false
  if (ids.length) emit('leave', ids)
}
const confirmTitle = computed(() => {
  const c = confirm.value
  if (!c) return ''
  return c.kind === 'empty' ? t('roomList.cleanupTitle', { n: c.ids.length }) : t('roomList.leaveTitle', { n: c.ids.length })
})
const confirmBody = computed(() => (confirm.value?.kind === 'empty' ? t('roomList.cleanupBody') : t('group.leaveConfirm')))

function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); if (menuFor.value) menuFor.value = null; else emit('close'); return }
  trapTab(event, root.value)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="room-list-sheet" @click.self="emit('close')">
      <div
        ref="root"
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-list-title"
        class="w-full sm:max-w-md max-h-[85vh] flex flex-col bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private"
        @keydown="onKeydown"
      >
        <div class="flex items-center gap-2 px-5 pt-4 pb-2">
          <h2 id="room-list-title" class="text-base font-semibold m-0 flex-1">{{ t('roomList.title') }}</h2>
          <button
            type="button"
            class="min-h-[44px] px-3 rounded-none border border-ink text-ink hover:bg-tint text-sm font-bold"
            :aria-pressed="selecting"
            data-testid="room-list-select"
            @click="toggleSelecting"
          >{{ selecting ? t('roomList.selectDone') : t('roomList.select') }}</button>
          <button ref="closeBtn" type="button" class="min-h-[44px] px-3 rounded-none text-ink hover:bg-tint text-sm font-bold" data-testid="room-list-close" @click="emit('close')">{{ t('group.close') }}</button>
        </div>

        <ul class="list-none m-0 px-3 pb-2 overflow-y-auto flex-1 min-h-0" data-testid="room-list">
          <li v-for="r in rooms" :key="r.roomId" class="relative" data-testid="room-list-row">
            <div class="flex items-center gap-1">
              <label
                v-if="selecting"
                class="flex-1 min-w-0 min-h-[56px] flex items-center gap-3 px-2 rounded-none hover:bg-tint cursor-pointer"
                data-testid="room-list-row-main"
              >
                <input v-model="picked" type="checkbox" :value="r.roomId" class="w-5 h-5 shrink-0" data-testid="room-list-check" />
                <PairPeerAvatar v-if="!r.isGroup" :device="r.peer" size="sm" />
                <RoomAvatars v-else :members="r.members" size="sm" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-semibold" data-testid="room-list-name">{{ r.label }}</span>
                  <span class="block text-xs text-text-secondary" data-testid="room-list-online">{{ statusText(r) }}</span>
                  <span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descPrivate') }}</span>
                </span>
              </label>
              <button
                v-else
                type="button"
                class="flex-1 min-w-0 min-h-[56px] flex items-center gap-3 px-2 text-left rounded-none bg-transparent border-0 hover:bg-tint cursor-pointer"
                :aria-current="r.current ? 'true' : undefined"
                data-testid="room-list-row-main"
                @click="onRow(r)"
              >
                <PairPeerAvatar v-if="!r.isGroup" :device="r.peer" size="sm" />
                <RoomAvatars v-else :members="r.members" size="sm" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm" :class="r.current ? 'font-extrabold' : 'font-semibold'" data-testid="room-list-name">{{ r.label }}</span>
                  <span class="block text-xs text-text-secondary" data-testid="room-list-online">{{ statusText(r) }}</span>
                </span>
              </button>
              <button
                v-if="!selecting"
                type="button"
                class="w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-none text-text-secondary hover:bg-tint"
                :aria-label="t('file.moreActions')"
                :aria-expanded="menuFor === r.roomId"
                data-testid="room-list-menu"
                @click="toggleMenu(r)"
              >⋯</button>
            </div>
            <div v-if="menuFor === r.roomId" class="absolute right-2 top-12 z-10 bg-surface border-2 border-ink rounded-none min-w-[9rem]" data-testid="room-list-menu-panel">
              <button v-if="r.isGroup" type="button" class="w-full min-h-[44px] px-4 text-left text-sm" data-testid="room-list-rename" @click="menuFor = null; emit('rename', r.roomId)">{{ t('roomList.rename') }}</button>
              <button type="button" class="w-full min-h-[44px] px-4 text-left text-sm text-danger" data-testid="room-list-leave" @click="askLeaveOne(r)">{{ t('roomList.leave') }}</button>
            </div>
          </li>
        </ul>

        <div v-if="confirm" class="mx-5 mb-2 pt-3 border-t border-scope-private/30" role="alertdialog" :aria-label="confirmTitle" data-testid="room-list-confirm">
          <p class="m-0 text-sm font-semibold">{{ confirmTitle }}</p>
          <p class="m-0 mt-1 text-xs text-text-secondary leading-relaxed">{{ confirmBody }}</p>
          <div class="mt-2 flex gap-2 justify-end">
            <button type="button" class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" data-testid="room-list-confirm-cancel" @click="confirm = null">{{ t('notification.cancel') }}</button>
            <button type="button" class="min-h-[44px] px-4 rounded-none bg-danger text-on-accent text-sm font-extrabold" data-testid="room-list-confirm-ok" @click="doLeave">{{ t('roomList.leave') }}</button>
          </div>
        </div>

        <div class="px-5 pb-4 pt-2 flex flex-col gap-2 border-t border-border">
          <button
            v-if="selecting"
            type="button"
            :disabled="picked.length === 0"
            class="w-full min-h-[44px] rounded-none bg-danger text-on-accent text-sm font-extrabold disabled:opacity-50"
            data-testid="room-list-leave-selected"
            @click="askLeaveMany"
          >{{ t('roomList.leaveSelected', { n: picked.length }) }}</button>
          <button
            v-if="!selecting && staleRooms.length > 0"
            type="button"
            class="w-full min-h-[44px] rounded-none border border-ink text-ink hover:bg-tint text-sm font-bold"
            data-testid="room-list-cleanup"
            @click="askCleanup"
          >{{ t('roomList.cleanup', { n: staleRooms.length }) }}</button>
          <button
            type="button"
            class="w-full min-h-[44px] rounded-none bg-scope-private text-on-accent text-sm font-extrabold"
            data-testid="room-list-create"
            @click="emit('create')"
          >＋ {{ t('roomList.create') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
