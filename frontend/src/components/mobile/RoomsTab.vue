<script setup>
/** 방 목록: 내 방 + 자동으로 묶이는 방. 탭하면 방을 바꾼다. 시트(방 바꾸기)에서도 같은 목록을 쓴다.
 *  줄 앞에는 기기 아바타 대신 방 종류 대표 아이콘(헤더·PC 탭과 같은 모양)을 둔다 */
import { useI18n } from 'vue-i18n'
import WifiIcon from '../icons/WifiIcon.vue'
import GlobeIcon from '../icons/GlobeIcon.vue'
import PeopleIcon from '../icons/PeopleIcon.vue'
import NavIcon from './NavIcon.vue'
const { t } = useI18n()
defineProps({
  rows: { type: Array, default: () => [] },
  scope: { type: String, default: 'ip' },
  ipCount: { type: Number, default: 0 },
  globalCount: { type: Number, default: 0 },
  /** 연결되기 전 기기 수 대신 보일 말 */
  linkText: { type: String, default: '' },
  pairEnabled: { type: Boolean, default: false },
  /** 방 바꾸기 창 안: 제목 줄을 숨기고, 하단 버튼은 누르면 창을 닫는다(부모가 create/enter-code에서 닫는다) */
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['select', 'create', 'enter-code'])
const rowCls = (cur) => ['touch-manipulation w-full min-h-[60px] py-2 px-3 flex items-center gap-3 text-left rounded-none border-b border-border border-l-4', cur ? 'bg-tint border-l-ink' : 'bg-surface border-l-transparent']
</script>

<template>
  <div class="flex flex-col" data-testid="rooms-tab">
    <h1 v-if="!compact" class="m-0 px-4 min-h-[52px] flex items-center gap-2 text-base font-extrabold text-ink border-b border-border" data-testid="page-title"><NavIcon name="rooms" data-testid="header-icon" />{{ t('mobile.navRooms') }}</h1>
    <h2 class="m-0 px-3 pt-4 pb-2 text-xs font-extrabold text-text-secondary" data-testid="rooms-private-title">{{ t('mobile.myRooms') }}<span class="font-normal" data-testid="room-desc-private"> · {{ t('mobile.descPrivate') }}</span></h2>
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
      <span class="shrink-0 inline-flex w-6 justify-center" data-testid="rooms-row-icon" data-kind="private"><PeopleIcon :size="22" class="text-ink" /></span>
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ r.label }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ linkText || t('mobile.deviceCount', { count: r.deviceCount }) }}</span>
    </button>

    <h2 class="m-0 px-3 pt-4 pb-2 text-xs font-extrabold text-text-secondary">{{ t('mobile.autoRooms') }}</h2>
    <button type="button" :class="rowCls(scope === 'ip')" :aria-current="scope === 'ip' ? 'true' : undefined" data-testid="rooms-row-ip" @click="emit('select', { kind: 'ip' })">
      <span class="shrink-0 inline-flex w-6 justify-center" data-testid="rooms-row-icon" data-kind="ip"><WifiIcon :size="22" class="text-ink" /></span>
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ t('shareScope.ip') }}</span><span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descIp') }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ linkText || t('mobile.deviceCount', { count: ipCount }) }}</span>
    </button>
    <button type="button" :class="rowCls(scope === 'global')" :aria-current="scope === 'global' ? 'true' : undefined" data-testid="rooms-row-global" @click="emit('select', { kind: 'global' })">
      <span class="shrink-0 inline-flex w-6 justify-center" data-testid="rooms-row-icon" data-kind="global"><GlobeIcon :size="22" class="text-[var(--color-bar-green)]" /></span>
      <span class="flex-1 min-w-0"><span class="block truncate font-bold text-ink">{{ t('shareScope.global') }}</span><span class="block text-xs text-text-secondary" data-testid="room-desc">{{ t('mobile.descGlobal') }}</span></span>
      <span class="shrink-0 text-xs text-text-secondary tabular-nums">{{ linkText || t('mobile.deviceCount', { count: globalCount }) }}</span>
    </button>

    <div v-if="pairEnabled" class="p-3 flex flex-col gap-2">
      <button type="button" class="min-h-[48px] rounded-none bg-ink text-on-ink font-extrabold text-sm" data-testid="rooms-create" @click="emit('create')">{{ t('mobile.newRoom') }}</button>
      <button type="button" class="min-h-[44px] rounded-none bg-transparent text-ink font-bold text-sm underline" data-testid="rooms-enter-code" @click="emit('enter-code')">{{ t('mobile.enterCode') }}</button>
    </div>
</div>
</template>
