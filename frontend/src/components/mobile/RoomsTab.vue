<script setup>
/** 방 목록: 내 방 + 자동으로 묶이는 방. 탭하면 방을 바꾼다. 시트(방 바꾸기)에서도 같은 목록을 쓴다 */
import { useI18n } from 'vue-i18n'
import RoomAvatars from '../room/RoomAvatars.vue'
import NavIcon from './NavIcon.vue'
import QrScanner from './QrScanner.vue'
import { ref } from 'vue'
const { t } = useI18n()
defineProps({
  rows: { type: Array, default: () => [] },
  scope: { type: String, default: 'ip' },
  ipCount: { type: Number, default: 0 },
  /** 같은 네트워크·전체 공유 방에 지금 접속한 다른 기기 [{identity}] */
  ipMembers: { type: Array, default: () => [] },
  globalMembers: { type: Array, default: () => [] },
  globalCount: { type: Number, default: 0 },
  pairEnabled: { type: Boolean, default: false },
  /** 시트 안에서는 아래 버튼을 숨긴다 */
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'invite-qr', 'scan-result', 'create', 'enter-code'])
const scanOpen = ref(false)
function onScanned(text) { scanOpen.value = false; emit('scan-result', text) }
const rowCls = (cur) => ['touch-manipulation w-full min-h-[60px] py-2 px-3 flex items-center gap-3 text-left rounded-none border-b border-border border-l-4', cur ? 'bg-tint border-l-ink' : 'bg-surface border-l-transparent']
</script>

<template>
  <div class="flex flex-col" data-testid="rooms-tab">
    <h1 v-if="!compact" class="m-0 px-4 min-h-[52px] flex items-center gap-2 text-base font-extrabold text-ink border-b border-border" data-testid="page-title"><NavIcon name="rooms" data-testid="header-icon" />{{ t('mobile.navRooms') }}</h1>
    <h2 class="m-0 px-3 pt-4 pb-2 text-xs font-extrabold text-text-secondary">{{ t('mobile.myRooms') }}</h2>
    <p v-if="!rows.length" class="m-0 px-3 pb-3 text-sm text-text-secondary">{{ t('mobile.noMyRooms') }}</p>
    <button
      v-for="r in rows"
      :key="r.roomId"
      type="button"
      :class="rowCls(r.current)"
      :aria-current="r.current ? 'true' : undefined"
      data-testid="rooms-row-private"
      @click="emit('select', { kind: 'private', roomId: r.roomId })"
    >
      <RoomAvatars :members="r.members || []" size="xs" overflow="ellipsis" fixed />
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ r.label }}</span><span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descPrivate') }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ t('mobile.deviceCount', { count: r.online + (r.connected ? 1 : 0) }) }}</span>
    </button>

    <h2 class="m-0 px-3 pt-4 pb-2 text-xs font-extrabold text-text-secondary">{{ t('mobile.autoRooms') }}</h2>
    <button type="button" :class="rowCls(scope === 'ip')" :aria-current="scope === 'ip' ? 'true' : undefined" data-testid="rooms-row-ip" @click="emit('select', { kind: 'ip' })">
      <RoomAvatars :members="ipMembers" size="xs" overflow="ellipsis" fixed />
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ t('shareScope.ip') }}</span><span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descIp') }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ t('mobile.deviceCount', { count: ipCount }) }}</span>
    </button>
    <button type="button" :class="rowCls(scope === 'global')" :aria-current="scope === 'global' ? 'true' : undefined" data-testid="rooms-row-global" @click="emit('select', { kind: 'global' })">
      <RoomAvatars :members="globalMembers" size="xs" overflow="ellipsis" fixed />
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ t('shareScope.global') }}</span><span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descGlobal') }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ t('mobile.deviceCount', { count: globalCount }) }}</span>
    </button>

    <div v-if="!compact" class="p-3 flex flex-col gap-2">
      <button type="button" class="min-h-[48px] rounded-none border-2 border-ink bg-surface text-ink font-extrabold text-sm" data-testid="rooms-qr" @click="scanOpen = true">{{ t('mobile.joinByQr') }}</button>
      <template v-if="pairEnabled">
        <button type="button" class="min-h-[48px] rounded-none bg-ink text-on-ink font-extrabold text-sm" data-testid="rooms-create" @click="emit('create')">{{ t('mobile.newRoom') }}</button>
        <button type="button" class="min-h-[44px] rounded-none bg-transparent text-ink font-bold text-sm underline" data-testid="rooms-enter-code" @click="emit('enter-code')">{{ t('mobile.enterCode') }}</button>
      </template>
    </div>
    <QrScanner v-if="scanOpen" @close="scanOpen = false" @result="onScanned" />
</div>
</template>
