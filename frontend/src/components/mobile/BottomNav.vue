<script setup>
/** 모바일 하단 내비게이션: 공유 / 방 / 설정. 키보드가 열리면 숨긴다 */
import { useI18n } from 'vue-i18n'
import NavIcon from './NavIcon.vue'
const { t } = useI18n()
defineProps({ tab: { type: String, default: 'share' }, hidden: { type: Boolean, default: false } })
const emit = defineEmits(['change'])
const TABS = [
  { id: 'share', key: 'mobile.navShare' },
  { id: 'rooms', key: 'mobile.navRooms' },
  { id: 'settings', key: 'mobile.navSettings' }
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
      class="flex-1 min-h-[52px] touch-manipulation flex flex-col items-center justify-center gap-0.5 rounded-none text-xs font-bold"
      :class="tab === tb.id ? 'bg-ink text-on-ink' : 'bg-surface text-text-secondary'"
      :aria-label="t('mobile.navTabAria', { name: t(tb.key) })"
      :aria-current="tab === tb.id ? 'page' : undefined"
      :data-testid="`nav-${tb.id}`"
      @click="emit('change', tb.id)"
    >
      <NavIcon :name="tb.id" />
      <span>{{ t(tb.key) }}</span>
    </button>
  </nav>
</template>
