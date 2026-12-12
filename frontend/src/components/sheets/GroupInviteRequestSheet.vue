<script setup>
/**
 * 그룹 방 초대 수락 창 (받는 쪽). PairRequestSheet와 같은 껍데기: 좁은 화면은 하단 시트, 넓은 화면은 가운데 대화상자.
 * 방 이름, 보낸 기기, 수락/거절. 수락하면 입장 정보를 받는 동안 "받는 중"을 보이고 끝나면 그 방으로 들어간다.
 * 첫 포커스는 "거절", Esc = 거절.
 */
import { ref, watch, nextTick, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOverlay } from '../../composables/ui/useOverlay'
import PairPeerAvatar from '../devices/PairPeerAvatar.vue'
import { isValidIdentity, identityName, deviceAndBrowser } from '../../utils/identity'
import { trapTab } from '../../utils/focusTrap'

const { t } = useI18n()
const props = defineProps({
  /** { inviteId, roomId, roomName, from, sameNetwork, state: 'asking'|'waiting' } 또는 null */
  request: { type: Object, default: null }
})
const emit = defineEmits(['respond', 'cancel'])
useOverlay('group-invite-request', { open: () => !!props.request, onClose: () => decline(), esc: false })

const root = ref(null)
const declineBtn = ref(null)
const waiting = computed(() => props.request?.state === 'waiting')
const from = computed(() => props.request?.from || null)
const fromName = computed(() => (from.value && isValidIdentity(from.value.identity) ? identityName(from.value.identity, t) : t('pair.unknownDevice')))
const fromText = computed(() => (from.value && isValidIdentity(from.value.identity) ? deviceAndBrowser(from.value, t) : ''))
const roomName = computed(() => props.request?.roomName || '')

function decline() {
  if (!props.request) return
  if (waiting.value) emit('cancel', props.request.inviteId)
  else emit('respond', false)
}
watch(() => props.request?.inviteId, async (id) => { if (!id) return; await nextTick(); declineBtn.value?.focus() }, { immediate: true, flush: 'post' })
function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); decline(); return }
  trapTab(event, root.value)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="request" class="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="group-invite-request-sheet">
      <div ref="root" role="alertdialog" aria-modal="true" aria-labelledby="group-invite-request-title" class="w-full sm:max-w-sm bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private p-5" @keydown="onKeydown">
        <h2 id="group-invite-request-title" class="text-base font-semibold m-0">{{ t('groupInvite.requestTitle') }}</h2>
        <p class="mt-3 mb-0 text-sm font-extrabold break-words" data-testid="group-invite-request-room">{{ roomName ? t('groupInvite.body', { room: roomName }) : t('groupInvite.bodyNoName') }}</p>
        <div class="mt-4 flex items-center gap-3 min-w-0">
          <PairPeerAvatar :device="from" />
          <div class="min-w-0 flex-1">
            <div class="text-xs text-text-secondary">{{ t('groupInvite.from') }}</div>
            <div class="text-sm font-semibold truncate" data-testid="group-invite-request-name">{{ fromName }}</div>
            <div class="text-xs text-text-secondary truncate">{{ fromText }}</div>
          </div>
          <span class="shrink-0 text-[11px] font-semibold px-2 py-1 rounded-[2px] bg-scope-private/10 text-scope-private">{{ request.sameNetwork ? t('pair.request.sameNetwork') : t('pair.request.otherNetwork') }}</span>
        </div>
        <div v-if="waiting" class="mt-4 text-center">
          <p class="m-0 text-sm font-semibold text-scope-private" role="status" data-testid="group-invite-request-getting">{{ t('groupInvite.getting') }}</p>
          <button ref="declineBtn" type="button" class="mt-3 min-h-[44px] px-5 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" data-testid="group-invite-request-cancel" @click="decline">{{ t('otherNet.cancel') }}</button>
        </div>
        <div v-else class="mt-4 grid grid-cols-2 gap-2">
          <button ref="declineBtn" type="button" class="min-h-[44px] px-5 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" data-testid="group-invite-request-decline" @click="emit('respond', false)">{{ t('groupInvite.decline') }}</button>
          <button type="button" class="min-h-[44px] px-5 rounded-none bg-scope-private text-on-accent text-sm font-semibold" data-testid="group-invite-request-accept" @click="emit('respond', true)">{{ t('groupInvite.accept') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
