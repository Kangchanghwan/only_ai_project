<script setup>
/**
 * 그룹 방 초대 시트: QR + "링크 복사" + 안내 2줄(10분 유효, 믿는 사람에게만).
 * 열 때마다 새 초대 입장권이 들어 있는 QR이다. 좁은 화면은 하단 시트, 넓은 화면은 가운데 대화상자. Esc = 닫기.
 */
import { ref, watch, nextTick } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import { trapTab } from '../../utils/focusTrap'
import PictureCodeShow from '../devices/PictureCodeShow.vue'
import OtherNetworkList from '../devices/OtherNetworkList.vue'
import { shareInvite } from '../../utils/shareInvite'
import { useNotification } from '../../composables/ui/useNotification'

import { useRosterPolling } from '../../composables/devices/useRosterPolling'
const { t } = useI18n()
const props = defineProps({
  /** { roomId, name, url, qrDataUrl, loading } 또는 null */
  sheet: { type: Object, default: null },
  /** 'picture' | 'qr' | 'link' | 'terminal'(리눅스 터미널 명령, 그림 코드와 같은 코드를 숫자로) (폰은 그림, PC는 QR이 기본: 부모가 정한다) */
  tab: { type: String, default: 'qr' },
  /** 그림 탭 상태 { code, expiresAt, request, requestCount } 또는 null */
  codeState: { type: Object, default: null },
  /** 이 방에 없는 다른 네트워크 기기 (QR 아래 "이 방에 초대" 목록) */
  otherNetwork: { type: Array, default: () => [] },
  otherMore: { type: Number, default: 0 }
})
const emit = defineEmits(['close', 'copy', 'tab', 'code-renew', 'code-decide', 'copy-command'])
useOverlay('group-invite', { open: () => !!props.sheet, onClose: () => emit('close'), esc: false }) // 뒤로 가기는 맨 위 오버레이만 닫는다
const TABS = ['picture', 'qr', 'link', 'terminal']
const tabLabel = (k) => (k === 'picture' ? t('code.tabPicture') : k === 'qr' ? t('code.tabQr') : k === 'link' ? t('code.tabLink') : t('code.tabTerminal'))
const isCodeTab = (k) => k === 'picture' || k === 'terminal'

/** 탭 목록에서 좌우 화살표로 이동 */
function onTabKey(event, i) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const next = TABS[(i + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
  emit('tab', next)
}

useRosterPolling(() => !!props.sheet)
const notification = useNotification()
function share() {
  return shareInvite({ url: props.sheet?.url, text: t('invite.shareText'), scope: 'group', t, notify: notification })
}
const root = ref(null)
const closeBtn = ref(null)

watch(
  () => props.sheet?.roomId,
  async (id) => {
    if (!id) return
    await nextTick()
    closeBtn.value?.focus()
  },
  { immediate: true, flush: 'post' }
)

function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  trapTab(event, root.value)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="sheet"
      class="fixed inset-0 z-[70] bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
      data-testid="group-invite-sheet"
      @click.self="emit('close')"
    >
      <div
        ref="root"
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-invite-title"
        class="w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private p-5"
        @keydown="onKeydown"
      >
        <h2 id="group-invite-title" class="text-base font-semibold m-0">{{ t('group.inviteTitle', { name: sheet.name }) }}</h2>
        <div role="tablist" class="mt-3 flex gap-1 p-1 rounded-none border border-border bg-background" data-testid="group-invite-tabs">
          <button
            v-for="(k, i) in TABS"
            :key="k"
            type="button"
            role="tab"
            :aria-selected="tab === k"
            :tabindex="tab === k ? 0 : -1"
            class="flex-1 min-h-[44px] rounded-none text-sm font-semibold transition-colors"
            :class="tab === k ? 'bg-scope-private text-on-accent' : 'text-text-secondary'"
            :data-testid="`group-invite-tab-${k}`"
            @click="emit('tab', k)"
            @keydown="onTabKey($event, i)"
          >{{ tabLabel(k) }}</button>
        </div>
        <PictureCodeShow
          v-if="isCodeTab(tab)"
          class="mt-4"
          :code="codeState?.code ?? null"
          :expires-at="codeState?.expiresAt ?? 0"
          :request="codeState?.request ?? null"
          :mode="tab"
          @copy-command="emit('copy-command', $event)"
          @renew="emit('code-renew')"
          @decide="emit('code-decide', $event)"
        />
        <p v-if="isCodeTab(tab)" class="m-0 mt-3 text-xs text-text-secondary leading-relaxed" data-testid="group-invite-picture-warning">{{ tab === 'terminal' ? t('code.terminalNote') : t('code.showNote') }}</p>
        <template v-else>
        <div v-if="tab === 'qr'" class="mt-4 flex justify-center">
          <img
            v-if="sheet.qrDataUrl"
            :src="sheet.qrDataUrl"
            width="280"
            height="280"
            alt="QR"
            class="rounded-none bg-white w-[min(70vw,280px)] h-auto aspect-square"
            data-testid="group-invite-qr"
          />
          <div v-else class="w-[min(70vw,280px)] aspect-square rounded-none bg-background animate-pulse" aria-hidden="true" data-testid="group-invite-loading"></div>
        </div>
        <p
          v-else
          class="mt-4 mb-0 p-3 rounded-none bg-background border border-border text-xs text-text-secondary break-all select-all"
          data-testid="group-invite-link"
        >{{ sheet.url || '…' }}</p>
        <p class="m-0 mt-4 text-sm text-text-primary" data-testid="group-invite-expiry">{{ t('group.inviteExpiry') }}</p>
        <p class="m-0 mt-1 text-xs text-text-secondary leading-relaxed" data-testid="group-invite-warning">{{ t('group.inviteWarning') }}</p>
        <button v-if="sheet.url" type="button" class="sm:hidden mt-4 w-full min-h-[48px] rounded-none bg-primary text-on-accent text-sm font-extrabold" data-testid="group-invite-share" @click="share">{{ t('inviteCard.share') }}</button>
        <OtherNetworkList class="mt-4" mode="group" :room-id="sheet.roomId" :devices="otherNetwork" :more="otherMore" />
        </template>
        <div class="mt-4 flex gap-2 justify-end">
          <button
            ref="closeBtn"
            type="button"
            class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
            data-testid="group-invite-close"
            @click="emit('close')"
          >{{ t('group.close') }}</button>
          <button
            v-if="!isCodeTab(tab)"
            type="button"
            class="min-h-[44px] px-4 rounded-none bg-scope-private text-on-accent text-sm font-semibold disabled:opacity-50"
            :disabled="!sheet.url"
            data-testid="group-invite-copy"
            @click="emit('copy')"
          >{{ t('group.inviteCopy') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
