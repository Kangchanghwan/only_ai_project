<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SenderLabel from './SenderLabel.vue'
import { FOLDER_PREVIEW_LIMIT } from '../utils/groupFolderItems'

const props = defineProps({
  /** groupFolderItems가 만든 folder-frame 항목 */
  frame: { type: Object, required: true },
  /** 테두리 안 파일이 전부 선택되어 있는지 (제목 aria-pressed) */
  allSelected: { type: Boolean, default: false },
  /** 내가 공유 중인 폴더인지 (⋯ 메뉴, 다시 연결, 탭 경고 줄을 보인다) */
  mine: { type: Boolean, default: false },
  /** 내 공유 상태: live | paused | needsPermission | otherTab */
  shareState: { type: String, default: '' }
})
const emit = defineEmits(['toggle-select', 'pause', 'resume', 'stop', 'reconnect'])

const { t } = useI18n()
const expanded = ref(false)

const lastName = computed(() => props.frame.path[props.frame.path.length - 1])
const prefix = computed(() => (props.frame.path.length > 1 ? props.frame.path.slice(0, -1).join(' › ') + ' ›' : ''))
const visibleItems = computed(() =>
  expanded.value ? props.frame.items : props.frame.items.slice(0, FOLDER_PREVIEW_LIMIT)
)
const hiddenCount = computed(() => Math.max(0, props.frame.items.length - FOLDER_PREVIEW_LIMIT))
const menuOpen = ref(false)
const mineHere = computed(() => props.mine && props.frame.showStatus)
const needsReconnect = computed(() => mineHere.value && props.shareState === 'needsPermission')
const paused = computed(() => mineHere.value && props.shareState === 'paused')
const otherTab = computed(() => mineHere.value && props.shareState === 'otherTab')
const live = computed(() => !needsReconnect.value && !paused.value && !otherTab.value && props.frame.folder?.status === 'live')
function pick(name) {
  menuOpen.value = false
  emit(name)
}
const owner = computed(() => props.frame.folder?.owner || null)
</script>

<template>
  <!-- 카드 바깥으로 테두리를 그린다: 카드에는 padding/margin/width를 주지 않는다 -->
  <section class="folder-frame relative mt-6 mb-2" data-testid="folder-frame" :data-folder-id="frame.folderId">
    <div
      class="folder-frame__border absolute -inset-x-1.5 -top-3 -bottom-1.5 border border-text-secondary/40 pointer-events-none"
      aria-hidden="true"
      data-testid="folder-frame-border"
    ></div>
    <div class="absolute left-0 right-0 -top-3 -translate-y-1/2 flex items-center justify-between gap-2 min-w-0 z-[1]" data-testid="folder-frame-title-row">
      <button
        type="button"
        class="min-w-0 flex items-center bg-background sm:bg-surface px-1.5 text-xs text-text-secondary hover:text-ink"
        :aria-pressed="allSelected"
        :aria-label="t('folderShare.selectAria', { name: frame.path.join(' › ') })"
        data-testid="folder-frame-title"
        @click="emit('toggle-select', frame)"
      >
        <span v-if="prefix" class="min-w-0 truncate pr-1" data-testid="folder-frame-prefix">{{ prefix }}</span>
        <span class="shrink-0 max-w-full truncate font-bold text-ink" data-testid="folder-frame-name">{{ lastName }}</span>
      </button>
      <span
        v-if="frame.showStatus"
        class="shrink min-w-0 flex items-center gap-1 bg-background sm:bg-surface px-1.5 text-xs text-text-secondary"
        :data-status="live ? 'live' : 'offline'"
        data-testid="folder-frame-status"
      >
        <span class="w-1.5 h-1.5 shrink-0 rounded-full" :class="live ? 'bg-scope-global' : 'bg-text-secondary/60'" aria-hidden="true"></span>
        <button
          v-if="needsReconnect"
          type="button"
          class="truncate font-bold text-ink underline"
          data-testid="folder-frame-reconnect"
          @click="emit('reconnect')"
        >{{ t('folderShare.reconnect') }}</button>
        <template v-else-if="live">
          <span class="truncate">{{ t('folderShare.live') }}<template v-if="owner && !mine"> · </template></span>
          <SenderLabel v-if="owner && !mine" :sender="owner" />
        </template>
        <span v-else-if="paused" class="truncate" data-testid="folder-frame-paused">{{ t('folderShare.paused') }}</span>
        <span v-else-if="otherTab" class="truncate" data-testid="folder-frame-other-tab">{{ t('folderShare.otherTab') }}</span>
        <span v-else class="truncate">{{ t('folderShare.offline') }}</span>
        <span v-if="mineHere" class="relative shrink-0">
          <button
            type="button"
            class="min-w-[24px] h-5 inline-flex items-center justify-center text-ink font-bold leading-none"
            :aria-label="t('folderShare.ownerMenuAria')"
            :aria-expanded="menuOpen"
            data-testid="folder-frame-more-menu"
            @click="menuOpen = !menuOpen"
          >&#8943;</button>
          <div
            v-if="menuOpen"
            class="absolute right-0 top-full mt-1 z-10 min-w-[9rem] border border-border bg-surface flex flex-col"
            role="menu"
            data-testid="folder-frame-menu"
          >
            <button v-if="shareState === 'live'" type="button" role="menuitem" class="min-h-[44px] px-3 text-left text-sm text-ink hover:bg-tint" data-testid="folder-menu-pause" @click="pick('pause')">{{ t('folderShare.pause') }}</button>
            <button v-else-if="shareState === 'paused'" type="button" role="menuitem" class="min-h-[44px] px-3 text-left text-sm text-ink hover:bg-tint" data-testid="folder-menu-resume" @click="pick('resume')">{{ t('folderShare.resume') }}</button>
            <button type="button" role="menuitem" class="min-h-[44px] px-3 text-left text-sm text-danger hover:bg-tint" data-testid="folder-menu-stop" @click="pick('stop')">{{ t('folderShare.stop') }}</button>
          </div>
        </span>
      </span>
    </div>

    <div class="flex flex-col gap-2" data-testid="folder-frame-items">
      <template v-for="item in visibleItems" :key="item.key">
        <slot name="card" :item="item" />
      </template>
      <button
        v-if="hiddenCount > 0"
        type="button"
        class="min-h-[44px] px-3 text-xs text-text-secondary hover:text-ink self-start"
        data-testid="folder-frame-more"
        @click="expanded = !expanded"
      >{{ expanded ? t('folderShare.collapse') : t('folderShare.more', { name: lastName, n: hiddenCount }) }}</button>
      <p v-if="mineHere" class="m-0 text-xs text-primary" data-testid="folder-frame-tabwarn">{{ t('folderShare.tabWarn') }}</p>
    </div>
  </section>
</template>
