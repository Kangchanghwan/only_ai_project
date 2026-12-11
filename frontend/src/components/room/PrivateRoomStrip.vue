<script setup>
/**
 * 방 탭 안내 띠 (전체 공유 경고 자리). 방 이름(예전 방은 상대 이름) + 접속 상태 + 암호화 안내 + "⋯" 메뉴(연결 끊기).
 * 상태는 색 점만이 아니라 글자("접속 중/나갔어요")로도 알려 준다.
 */
import { computed, ref, watch, nextTick } from 'vue'
import { useEscapeClose } from '../../composables/ui/useEscapeClose'
import { useI18n } from 'vue-i18n'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'
import RoomAvatars from './RoomAvatars.vue'
import { isValidIdentity, identityName } from '../../utils/identity'
import { isGroupRoomId } from '../../utils/groupRoom'

const { t } = useI18n()
const props = defineProps({
  /** { roomId, peer, status: 'online'|'offline'|'connecting'|'left' } */
  room: { type: Object, required: true },
  /** 같은 이름 방이 여럿일 때 번호가 붙은 표시 이름(없으면 room.name) */
  displayName: { type: String, default: '' },
  /** 그룹 방: 지금 방에 있는 기기 수(나 포함). 모르면 null */
  memberCount: { type: Number, default: null },
  /** 지금 방에 있는 다른 기기들(나 제외). 상태 줄 이름과 아바타에 쓴다 */
  others: { type: Array, default: () => [] },
  /** 지금 접속 중인 다른 기기 [{identity}]. 없으면 others로 만든다 */
  members: { type: Array, default: null },
  /** 내 기기 {socketId?, identity}. 있으면 아바타 맨 앞에 둔다(코랄 링) */
  me: { type: Object, default: null }
})
const emit = defineEmits(['leave', 'invite', 'rename'])

const isGroup = computed(() => isGroupRoomId(props.room.roomId))
const groupTitle = computed(() => props.displayName.trim() || (typeof props.room.name === 'string' ? props.room.name.trim() : '') || t('group.unnamed'))
const otherNames = computed(() =>
  props.others.filter((d) => isValidIdentity(d?.identity)).slice(0, 2).map((d) => identityName(d.identity, t))
)
// 다른 기기가 0대면 "아직 나만 있어요", 1대 이상이면 "기기 N대 · 이름 · 이름" (N은 나 포함)
const hasOthers = computed(() => (props.memberCount != null && props.memberCount > 1) || props.others.length > 0)
// 모바일(<640px)은 이름 없이 "기기 N대"만 보인다
const groupCountOnly = computed(() => {
  const n = props.memberCount != null ? props.memberCount : props.others.length + 1
  return hasOthers.value ? t('group.members', { n }) : t('group.alone')
})
const groupStatus = computed(() => {
  if (!hasOthers.value) return t('group.alone')
  const n = props.memberCount != null ? props.memberCount : props.others.length + 1
  return [t('group.members', { n }), ...otherNames.value].join(' · ')
})
// 모바일 머리글과 같은 규칙: 나를 맨 앞에 두고 다른 기기를 잇는다
const avatarMembers = computed(() => {
  const others = props.members ?? props.others.filter((d) => isValidIdentity(d?.identity)).map((d) => ({ identity: d.identity }))
  const meId = props.me && isValidIdentity(props.me.identity) ? props.me : null
  if (!meId) return others
  const rest = others.filter((d) => !(d.socketId && meId.socketId && d.socketId === meId.socketId))
  return [{ socketId: meId.socketId, identity: meId.identity }, ...rest]
})

const menuOpen = ref(false)
const confirming = ref(false)
const status = computed(() => (['online', 'offline', 'connecting', 'left'].includes(props.room.status) ? props.room.status : 'online'))
const STATUS_TEXT = { online: 'pair.statusOnline', offline: 'pair.statusOffline', connecting: 'pair.statusConnecting', left: 'pair.statusLeft' }
const name = computed(() => (isValidIdentity(props.room.peer?.identity) ? identityName(props.room.peer.identity, t) : t('pair.unknownDevice')))

function toggleMenu() {
  menuOpen.value = !menuOpen.value
  confirming.value = false
}
const cancelBtn = ref(null)
let returnFocusTo = null
function askLeave() {
  returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
  confirming.value = true
}
// 확인이 뜨면 포커스를 안으로(취소 버튼), 닫히면 눌렀던 곳(없으면 ⋯ 버튼)으로 돌려준다
const moreBtn = ref(null)
watch(confirming, async (on, was) => {
  await nextTick()
  if (on) cancelBtn.value?.focus()
  else if (was) {
    const target = returnFocusTo && document.contains(returnFocusTo) ? returnFocusTo : moreBtn.value
    target?.focus?.()
    returnFocusTo = null
  }
})
useEscapeClose(() => confirming.value, () => closeAll())
function closeAll() {
  menuOpen.value = false
  confirming.value = false
}
function doRename() {
  closeAll()
  emit('rename', props.room.roomId)
}
function doLeave() {
  closeAll()
  emit('leave', props.room.roomId)
}
</script>

<template>
  <div
    class="mb-4 rounded-none border border-scope-private bg-scope-private/10 p-3 text-sm text-text-primary"
    role="note"
    data-testid="private-strip"
    @keydown.esc="closeAll"
  >
    <div class="flex items-center gap-3 min-w-0">
      <div v-if="isGroup" class="hidden sm:block shrink-0"><RoomAvatars :members="avatarMembers" size="md" overflow="ellipsis" highlight-first loose :max="5" data-testid="group-avatars" /></div>
      <PairPeerAvatar v-else :device="room.peer" />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-x-2 min-w-0 flex-wrap">
          <div class="flex items-center gap-2 min-w-0 flex-nowrap max-w-full">
          <span class="font-semibold truncate min-w-0" data-testid="private-strip-title">{{ isGroup ? groupTitle : t('pair.stripTitle', { name }) }}</span>
          <button
            v-if="isGroup"
            type="button"
            class="shrink-0 inline-flex items-center justify-center w-8 h-8 -my-1 rounded-none bg-transparent border-0 text-text-secondary hover:bg-tint cursor-pointer"
            :aria-label="t('roomList.rename')"
            :title="t('roomList.rename')"
            data-testid="room-rename"
            @click="doRename"
          >✎</button>
          </div>
          <span
            v-if="isGroup"
            class="hidden sm:inline-flex items-center gap-1 text-xs"
            :class="hasOthers ? 'text-scope-private' : 'text-text-secondary'"
            data-testid="group-members"
          >{{ groupStatus }}</span>
          <span
            v-if="isGroup"
            class="sm:hidden flex basis-full items-center gap-1 text-xs"
            :class="hasOthers ? 'text-scope-private' : 'text-text-secondary'"
            data-testid="group-members-short"
          >{{ groupCountOnly }}</span>
          <span
            v-else
            class="inline-flex items-center gap-1 text-xs"
            :class="status === 'online' ? 'text-scope-private' : 'text-text-secondary'"
            data-testid="private-status"
            :data-status="status"
          >
            <span
              class="inline-block w-2 h-2 rounded-none"
              :class="[status === 'online' ? 'bg-scope-private' : status === 'connecting' ? 'bg-text-secondary animate-pulse' : status === 'offline' ? 'border border-text-secondary' : 'bg-text-secondary']"
              data-testid="private-status-dot"
              aria-hidden="true"
            ></span>
            {{ t(STATUS_TEXT[status]) }}
          </span>
        </div>
        <p class="m-0 mt-0.5 text-xs text-text-secondary leading-relaxed"><svg class="inline-block w-3.5 h-3.5 mr-1 -mt-0.5 align-middle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><template v-if="isGroup"><span class="sm:hidden" data-testid="group-desc-short">{{ t('group.joinBodyShort') }}</span><span class="hidden sm:inline">{{ t('group.joinBody') }}</span></template><template v-else>{{ t('pair.stripNote') }}</template></p>
      </div>
      <button
        type="button"
        class="shrink-0 min-h-[44px] px-4 rounded-none text-sm font-semibold bg-scope-private text-on-accent sm:bg-surface sm:border sm:border-scope-private sm:text-scope-private"
        data-testid="group-invite"
        @click="emit('invite', room.roomId)"
      ><span class="sm:hidden">{{ t('group.invite') }}</span><span class="hidden sm:inline">{{ t('group.inviteShort') }}</span></button>
      <div class="relative shrink-0">
        <button
          type="button"
          class="w-11 h-11 inline-flex items-center justify-center rounded-none text-text-secondary"
          :aria-label="t('file.moreActions')"
          :aria-expanded="menuOpen"
          data-testid="private-menu"
          ref="moreBtn"
          @click="toggleMenu"
        >⋯</button>
        <div v-if="menuOpen && !confirming" class="absolute right-0 top-full z-20 bg-surface border-2 border-ink rounded-none min-w-[8rem]">
          <button
            v-if="isGroup"
            type="button"
            class="w-full min-h-[44px] px-4 text-left text-sm"
            data-testid="private-rename"
            @click="doRename"
          >{{ t('roomList.rename') }}</button>
          <button
            type="button"
            class="w-full min-h-[44px] px-4 text-left text-sm text-danger"
            data-testid="private-leave"
            @click="askLeave"
          >{{ isGroup ? t('group.leave') : t('pair.leave') }}</button>
        </div>
      </div>
    </div>
    <div v-if="confirming" class="mt-3 pt-3 border-t border-scope-private/30" role="alertdialog" :aria-label="isGroup ? t('group.leave') : t('pair.leaveConfirmTitle')" data-testid="private-leave-confirm">
      <p class="m-0 text-sm font-semibold">{{ isGroup ? t('group.leave') : t('pair.leaveConfirmTitle') }}</p>
      <p class="m-0 mt-1 text-xs text-text-secondary leading-relaxed">{{ isGroup ? t('group.leaveConfirm') : t('pair.leaveConfirmBody') }}</p>
      <div class="mt-2 flex gap-2 justify-end">
        <button type="button" class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" ref="cancelBtn" data-testid="private-leave-cancel" @click="closeAll">{{ t('notification.cancel') }}</button>
        <button type="button" class="min-h-[44px] px-4 rounded-none bg-danger text-on-accent text-sm font-extrabold" data-testid="private-leave-ok" @click="doLeave">{{ isGroup ? t('group.leave') : t('pair.leave') }}</button>
      </div>
    </div>
  </div>
</template>
