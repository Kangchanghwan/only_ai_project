<script setup>
/**
 * 공유 탭 2행: 내 기기 카드(항상 첫 번째) + 다른 기기 세로 카드(가로 스크롤) + 맨 끝 "기기 연결" 카드.
 * 오른쪽에 가려진 기기 카드가 있으면 오른쪽 끝에 "› +N" 상자를 겹쳐 보이고, 누르면 끝까지 부드럽게 스크롤한다.
 */
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DeviceMiniCard from './DeviceMiniCard.vue'
import AnimalAvatar from '../AnimalAvatar.vue'
import { isValidIdentity } from '../../utils/identity'
const { t } = useI18n()
const props = defineProps({
  devices: { type: Array, default: () => [] },
  /** 내 기기 { socketId, identity, deviceLabel?, browser? } (없으면 내 카드는 없음) */
  me: { type: Object, default: null },
  pairable: { type: Boolean, default: true },
  /** 피드를 내리면 한 줄(아바타 겹침 + 기기 N대 + 펼치기)로 접힌다 */
  collapsed: { type: Boolean, default: false }
})
const emit = defineEmits(['connect', 'expand'])
const all = computed(() => [props.me, ...props.devices].filter(Boolean))
const total = computed(() => all.value.length)
const miniAvatars = computed(() => all.value.filter((d) => isValidIdentity(d.identity)).slice(0, 5))

const scroller = ref(null)
const hidden = ref(0)
const atEnd = ref(true)
const showMore = computed(() => hidden.value > 0 && !atEnd.value)

function measure() {
  const el = scroller.value
  if (!el) return
  const edge = el.getBoundingClientRect().right
  let n = 0
  for (const c of el.querySelectorAll('[data-testid="device-chip"]')) {
    if (c.getBoundingClientRect().right > edge + 1) n++
  }
  hidden.value = n
  atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
}
let endTimer = null
/** 끝까지 간다: 부드러운 스크롤이 레이아웃 변화로 중간에 멈추면 끝에 닿을 때까지 다시 보낸다 */
function scrollToEnd() {
  const el = scroller.value
  if (!el) return
  clearTimeout(endTimer)
  let tries = 0
  const go = (smooth) => {
    el.scrollTo({ left: el.scrollWidth, behavior: smooth ? 'smooth' : 'auto' })
    endTimer = setTimeout(() => {
      measure()
      if (!atEnd.value && tries++ < 6) go(false)
    }, smooth ? 450 : 120)
  }
  go(true)
}
let ro = null
onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  if (typeof ResizeObserver !== 'undefined' && scroller.value) { ro = new ResizeObserver(measure); ro.observe(scroller.value) }
})
onBeforeUnmount(() => { window.removeEventListener('resize', measure); ro?.disconnect(); clearTimeout(endTimer) })
watch(() => [props.devices.length, !!props.me], () => nextTick(measure))
</script>

<template>
  <div class="shrink-0 relative border-b border-border bg-surface" data-testid="devices-strip" :data-collapsed="collapsed ? 'true' : 'false'">
    <!-- 펼친 줄: grid 행 높이(1fr↔0fr)로 접고 편다 -->
    <div class="strip-rows" :class="collapsed ? 'is-closed' : ''" :inert="collapsed" :aria-hidden="collapsed ? 'true' : undefined">
      <div class="strip-inner relative">
    <div ref="scroller" class="flex items-stretch gap-2 overflow-x-auto px-3 py-2 no-scrollbar" style="scrollbar-width: none" data-testid="devices-chips" @scroll.passive="measure">
      <DeviceMiniCard v-if="me" :device="me" is-me :pairable="false" />
      <DeviceMiniCard v-for="d in devices" :key="d.socketId || d.browser" :device="d" :pairable="pairable" />
      <button
        type="button"
        class="shrink-0 w-[84px] min-h-[96px] flex flex-col items-center justify-center gap-1 rounded-none border-2 border-ink bg-surface text-ink"
        data-testid="devices-connect"
        @click="emit('connect')"
      >
        <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        <span class="text-xs font-extrabold px-1 leading-tight text-center">{{ t('mobile.connectDevice') }}</span>
      </button>
    </div>
    <button
      v-if="showMore"
      type="button"
      class="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-0.5 rounded-none border border-white/70 bg-[#0B1F4D] text-white font-extrabold text-sm"
      :aria-label="t('mobile.moreDevices', { n: hidden })"
      data-testid="devices-more"
      @click="scrollToEnd"
    >
      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
      <span class="tabular-nums">+{{ hidden }}</span>
    </button>
      </div>
    </div>
    <!-- 접힌 줄 -->
    <div class="strip-rows strip-mini" :class="collapsed ? '' : 'is-closed'" :inert="!collapsed" :aria-hidden="collapsed ? undefined : 'true'">
      <div class="strip-inner">
        <button
          type="button"
          class="w-full h-10 px-3 flex items-center gap-2 rounded-none bg-transparent text-left"
          :aria-expanded="collapsed ? 'false' : 'true'"
          :aria-label="t('mobile.expandAria')"
          data-testid="devices-expand"
          @click="emit('expand')"
        >
          <span class="flex items-center shrink-0">
            <span v-for="(d, i) in miniAvatars" :key="d.socketId || i" class="inline-flex rounded-full ring-2" :class="[i ? '-ml-2' : '', d === me ? 'ring-primary' : 'ring-surface']" data-testid="mini-avatar" :data-me="d === me ? 'true' : undefined"><AnimalAvatar :identity="d.identity" size="xs" /></span>
          </span>
          <span class="flex-1 min-w-0 text-sm font-bold text-ink truncate" data-testid="devices-total">{{ t('mobile.deviceTotal', { n: total }) }}</span>
          <span class="shrink-0 inline-flex items-center gap-0.5 text-sm font-bold text-ink">{{ t('mobile.expand') }}<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
        </button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.no-scrollbar::-webkit-scrollbar { display: none; }
.strip-rows { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 150ms ease; }
.strip-rows.is-closed { grid-template-rows: 0fr; }
.strip-inner { overflow: hidden; min-height: 0; }
@media (prefers-reduced-motion: reduce) { .strip-rows { transition: none; } }
</style>
