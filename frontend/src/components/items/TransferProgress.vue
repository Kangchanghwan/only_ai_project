<script setup>
/**
 * 작업 영역 안(inline)에 표시되는 전송 진행 패널. 업로드/다운로드 진행 상태 자체는 App.vue가 관리하고
 * 이 컴포넌트는 props로 받아 그리기만 한다. 취소 이벤트는 그대로 위로 올린다.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import UploadProgressItem from './UploadProgressItem.vue'
import { retryUpload, forgetUpload } from '../../utils/uploadProgress'
import { notificationService } from '../../services/notificationService'
import { etaLabel } from '../../utils/transferEta'

const { t, locale } = useI18n()

const props = defineProps({
  uploads: { type: Map, default: () => new Map() }
})
const emit = defineEmits(['cancel-upload', 'cancel-all'])

function dismiss(id) {
  forgetUpload(id)
  notificationService.removeUpload(id)
}

/** 취소할 수 있는 진행 중 업로드 수 (다운로드·완료·실패 제외) */
const cancellableCount = computed(() => {
  let count = 0
  for (const upload of props.uploads.values()) {
    if (upload.cancellable && upload.status === 'uploading') count++
  }
  return count
})

// 진행 패널이 화면 아래로 벗어나 있으면(방 QR 카드 아래 등) 화면 맨 아래에 한 줄 요약을 보인다. 누르면 패널로 간다
const panelEl = ref(null)
const below = ref(false)
let io = null
watch(panelEl, (el) => {
  io?.disconnect()
  io = null
  below.value = false
  if (!el || typeof IntersectionObserver === 'undefined') return
  io = new IntersectionObserver(([e]) => { below.value = !e.isIntersecting && e.boundingClientRect.top > 0 }, { rootMargin: '0px 0px -110px 0px' })
  io.observe(el)
})
onBeforeUnmount(() => io?.disconnect())
const summary = computed(() => {
  const list = [...props.uploads.values()].filter((u) => u.status === 'uploading')
  if (!list.length) return null
  const etas = list.map((u) => u.etaSec)
  return {
    name: list.length === 1 ? list[0].fileName : t('notification.activeHeader', { count: list.length }),
    percent: Math.floor(list.reduce((n, u) => n + (u.percent || 0), 0) / list.length),
    eta: etas.every((x) => x > 0) ? t('notification.timeLeft', { time: etaLabel(Math.max(...etas), locale.value) }) : ''
  }
})
</script>

<template>
  <div v-if="below && summary" class="mini-anchor max-sm:hidden">
    <button type="button" class="mini" data-testid="transfer-mini" @click="panelEl?.scrollIntoView({ block: 'center' })">
      <span class="mini-name">{{ summary.name }}</span>
      <span v-if="summary.eta" class="mini-eta">{{ summary.eta }}</span>
      <span class="mini-pct">{{ summary.percent }}%</span>
      <span class="mini-bar" :style="{ width: summary.percent + '%' }" aria-hidden="true"></span>
    </button>
  </div>
  <div role="region"
    ref="panelEl"
    v-if="uploads && uploads.size > 0"
    class="upload-panel"
    data-testid="transfer-progress"
    data-prerender-strip
    :aria-label="t('notification.activeHeader', { count: uploads.size })"
  >
    <div class="upload-header">
      <span>{{ t('notification.activeHeader', { count: uploads.size }) }}</span>
      <button
        v-if="cancellableCount >= 2"
        type="button"
        class="cancel-all-btn"
        @click="emit('cancel-all')"
      >{{ t('notification.cancelAll') }}</button>
    </div>
    <div class="upload-list">
      <UploadProgressItem
        v-for="[id, upload] in uploads"
        :key="id"
        :file-name="upload.fileName"
        :percent="upload.percent"
        :status="upload.status"
        :cancellable="!!upload.cancellable"
        :locked="!!upload.locked"
        :enc-percent="upload.encPercent || 0"
        :convert="!!upload.convert"
        :convert-done="!!upload.convertDone"
        :retryable="!!upload.retryable"
        :eta-sec="upload.etaSec ?? null"
        @cancel="emit('cancel-upload', id)"
        @retry="retryUpload(id)"
        @dismiss="dismiss(id)"
      />
    </div>
  </div>
</template>

<style scoped>
/* 높이 0 인 자리: 화면 맨 아래에 붙되 다른 배치를 밀지 않는다 */
.mini-anchor { position: sticky; bottom: var(--transfer-bottom, 0px); height: 0; z-index: 20; }
.mini {
  position: absolute; left: 0; right: 0; bottom: 0;
  display: flex; align-items: center; gap: 0.75rem; min-height: 44px; padding: 0 1rem;
  border: 2px solid var(--color-ink); border-radius: 0;
  background: var(--color-surface); color: var(--color-text-primary);
  font-size: 0.8125rem; font-weight: 600; text-align: start; cursor: pointer;
}
.mini-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mini-eta { font-weight: 400; color: var(--color-text-secondary); }
.mini-pct { font-variant-numeric: tabular-nums; }
.mini-bar { position: absolute; left: 0; bottom: 0; height: 4px; background: var(--color-scope-private); }
.upload-panel {
  margin: 1rem 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: 0;
  background: var(--color-background);
  color: var(--color-text-primary);
}
.upload-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.875rem;
  font-weight: 600;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}
.cancel-all-btn {
  min-height: 44px;
  padding: 0 0.75rem;
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-text-primary);
  border-radius: 0;
  font-size: 0.8125rem;
  cursor: pointer;
}
.cancel-all-btn:hover { background: color-mix(in srgb, var(--color-ink) 10%, transparent); }
.upload-list { max-height: 18rem; overflow-y: auto; }
</style>
