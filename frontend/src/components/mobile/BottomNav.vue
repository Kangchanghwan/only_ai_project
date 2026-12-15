<script setup>
/** 모바일 하단 내비게이션: 공유 / 방 / 설정. 키보드가 열리면 숨긴다 */
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import NavIcon from './NavIcon.vue'
import AnimalAvatar from '../devices/AnimalAvatar.vue'
import { isValidIdentity } from '../../utils/identity'
const { t } = useI18n()
const props = defineProps({
  tab: { type: String, default: 'share' },
  hidden: { type: Boolean, default: false },
  /** 공유 탭 새 항목 수(0이면 없음) / 방 탭 새 소식 점 / 설정 탭에 보일 내 동물 */
  shareBadge: { type: Number, default: 0 },
  /** 공유 탭 아이콘 숫자 배지: 이 방의 전체 항목 수(텍스트 + 파일). 0이면 없음 */
  itemCount: { type: Number, default: 0 },
  roomsDot: { type: Boolean, default: false },
  myIdentity: { type: Object, default: null }
})
const fmt = (n) => (n > 99 ? '99+' : String(n))
const ariaFor = (tb) => {
  const base = t('mobile.navTabAria', { name: t(tb.key) })
  if (tb.id === 'share' && props.shareBadge > 0) return `${base}, ${t('mobile.navNewItems', { n: props.shareBadge })}`
  if (tb.id === 'rooms' && props.roomsDot) return `${base}, ${t('mobile.navNewNews')}`
  return base
}
const emit = defineEmits(['change'])
// 다시 나타날 때만 페이드(첫 마운트에는 없음: 첫 페인트가 투명하면 LCP 자격을 잃는다)
const everHidden = ref(false)
watch(() => props.hidden, (h) => { if (h) everHidden.value = true }, { flush: 'sync' })
const TABS = [
  { id: 'share', key: 'mobile.navShare' },
  { id: 'rooms', key: 'mobile.navRooms' },
  { id: 'settings', key: 'mobile.navSettings' }
]
</script>

<template>
  <nav
    v-show="!hidden"
    :class="{ 'nav-fade': everHidden }"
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
      :aria-label="ariaFor(tb)"
      :aria-current="tab === tb.id ? 'page' : undefined"
      :data-testid="`nav-${tb.id}`"
      @click="emit('change', tb.id)"
    >
      <span class="relative inline-flex">
        <span v-if="tb.id === 'settings' && isValidIdentity(myIdentity)" class="inline-flex rounded-full ring-2 ring-primary" data-testid="nav-settings-avatar"><AnimalAvatar :identity="myIdentity" size="xs" /></span>
        <NavIcon v-else :name="tb.id" />
        <span v-if="tb.id === 'share' && itemCount > 0" class="absolute left-[14px] -top-[7px] min-w-4 h-4 px-1 bg-ink text-on-ink text-[10px] font-extrabold leading-4 text-center tabular-nums whitespace-nowrap rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="nav-share-count">{{ fmt(itemCount) }}</span>
        <span v-if="tb.id === 'share' && shareBadge > 0" class="absolute -left-1 -top-1 w-2.5 h-2.5 bg-primary rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="nav-share-dot"></span>
        <span v-if="tb.id === 'rooms' && roomsDot" class="absolute -right-1 -top-1 w-2.5 h-2.5 bg-primary rounded-[2px] ring-[1.5px] ring-surface" aria-hidden="true" data-testid="nav-rooms-dot"></span>
      </span>
      <span>{{ t(tb.key) }}</span>
    </button>
  </nav>
</template>
