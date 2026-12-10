<script setup>
/** 모바일 하단 내비게이션: 공유 / 방 / 설정. 키보드가 열리면 숨긴다 */
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps({ tab: { type: String, default: 'share' }, hidden: { type: Boolean, default: false } })
const emit = defineEmits(['change'])
const TABS = [
  { id: 'share', key: 'mobile.navShare', d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12' },
  { id: 'rooms', key: 'mobile.navRooms', d: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' },
  { id: 'settings', key: 'mobile.navSettings', d: 'M4 6h16M4 12h16M4 18h16' }
]
</script>

<template>
  <nav
    v-show="!hidden"
    class="shrink-0 flex border-t-2 border-ink bg-surface pb-[env(safe-area-inset-bottom)]"
    :aria-label="t('mobile.navLabel')"
    data-testid="bottom-nav"
  >
    <button
      v-for="tb in TABS"
      :key="tb.id"
      type="button"
      class="flex-1 min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-none text-xs font-bold"
      :class="tab === tb.id ? 'bg-ink text-on-ink' : 'bg-surface text-text-secondary'"
      :aria-current="tab === tb.id ? 'page' : undefined"
      :data-testid="`nav-${tb.id}`"
      @click="emit('change', tb.id)"
    >
      <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="tb.d" /></svg>
      <span>{{ t(tb.key) }}</span>
    </button>
  </nav>
</template>
