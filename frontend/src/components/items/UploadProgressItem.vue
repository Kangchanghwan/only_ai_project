<script setup>
import { useI18n } from 'vue-i18n'
import { etaLabel } from '../../utils/transferEta'

const { t, locale } = useI18n()
const emit = defineEmits(['cancel', 'retry', 'dismiss'])

defineProps({
  /** 실패했고 다시 올려 볼 수 있다 */
  retryable: {
    type: Boolean,
    default: false
  },
  cancellable: {
    type: Boolean,
    default: false
  },
  /** 비밀번호 잠금 업로드: 잠그는 중 / 올리는 중 2단으로 보여 준다 */
  locked: {
    type: Boolean,
    default: false
  },
  /** PDF로 변환: 변환 중(진행률 없음) → 올리는 중(진행률) 2단으로 보여 준다 */
  convert: {
    type: Boolean,
    default: false
  },
  convertDone: {
    type: Boolean,
    default: false
  },
  /** 남은 시간(초). 모르면 null */
  etaSec: {
    type: Number,
    default: null
  },
  encPercent: {
    type: Number,
    default: 0
  },
  fileName: {
    type: String,
    required: true
  },
  percent: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    required: true,
    validator: (value) => ['uploading', 'completed', 'failed'].includes(value)
  }
})
</script>

<template>
  <div class="upload-item">
    <div class="file-info">
      <span class="file-name">{{ fileName }}</span>
      <span v-if="status === 'uploading' && etaSec > 0" class="time-left" data-testid="time-left">{{ t('notification.timeLeft', { time: etaLabel(etaSec, locale) }) }}</span>
      <span class="status-indicator">
        <template v-if="status === 'completed'">✓</template>
        <template v-else-if="status === 'failed'">✗</template>
        <template v-else-if="convert && !convertDone"></template>
        <template v-else>{{ percent }}%</template>
      </span>
      <button
        v-if="cancellable && status === 'uploading'"
        type="button"
        class="cancel-btn"
        :aria-label="t('notification.cancel')"
        :title="t('notification.cancel')"
        @click="emit('cancel')"
      ><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>
    <div v-if="status === 'failed'" class="fail-actions">
      <button v-if="retryable" type="button" class="fail-btn" data-testid="upload-retry" :aria-label="`${t('notification.retry')} ${fileName}`" @click="emit('retry')">{{ t('notification.retry') }}</button>
      <button type="button" class="fail-btn" data-testid="upload-dismiss" :aria-label="`${t('help.close')} ${fileName}`" @click="emit('dismiss')">{{ t('help.close') }}</button>
    </div>
    <div v-if="convert && status === 'uploading'" class="progress-bar locked-bar" data-testid="convert-progress">
      <div class="convert-half">
        <div v-if="!convertDone" class="convert-busy"></div>
        <div v-else class="progress-fill lock-enc" style="width: 100%"></div>
      </div>
      <div class="convert-half">
        <div class="progress-fill lock-up" :style="{ width: (convertDone ? percent : 0) + '%' }"></div>
      </div>
    </div>
    <div v-else-if="locked && status === 'uploading'" class="progress-bar locked-bar" data-testid="locked-progress">
      <div class="progress-fill lock-enc" :style="{ width: encPercent / 2 + '%' }"></div>
      <div class="progress-fill lock-up" :style="{ width: percent / 2 + '%' }"></div>
    </div>
    <div v-else class="progress-bar">
      <div
        class="progress-fill"
        :class="status"
        :style="{ width: percent + '%' }"
      ></div>
    </div>
    <div v-if="convert && status === 'uploading'" class="lock-steps" data-testid="convert-steps">
      <span :class="convertDone ? 'done' : 'on'">{{ t('file.convertingPdf') }}</span>
      <span :class="convertDone ? (percent >= 100 ? 'done' : 'on') : ''">{{ t('lock.progress.uploading') }}{{ convertDone ? ` ${percent}%` : '' }}</span>
    </div>
    <div v-else-if="locked && status === 'uploading'" class="lock-steps">
      <span :class="encPercent >= 100 ? 'done' : 'on'">{{ t('lock.progress.encrypting') }} {{ encPercent }}%</span>
      <span :class="percent >= 100 ? 'done' : (encPercent > 0 ? 'on' : '')">{{ t('lock.progress.uploading') }} {{ percent }}%</span>
    </div>
  </div>
</template>

<style scoped>
.upload-item {
  padding: 8px 0;
}

.file-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.25rem;
  margin-bottom: 4px;
}

.file-name {
  font-size: 0.8125rem;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
  min-width: 0;
}

.cancel-btn {
  flex: none;
  /* 실제 터치 영역 44px */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -0.5rem -0.5rem -0.5rem 0;
  line-height: 1;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 0;
  color: var(--color-text-primary);
  font-size: 0.875rem;
  cursor: pointer;
}

.cancel-btn:hover {
  background: color-mix(in srgb, var(--color-ink) 15%, transparent);
}

.fail-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-bottom: 4px;
}

.fail-btn {
  min-width: 44px;
  min-height: 44px;
  padding: 0 0.75rem;
  background: transparent;
  border: 1px solid var(--color-border);
  border-radius: 0;
  color: var(--color-text-primary);
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.fail-btn:hover {
  background: color-mix(in srgb, var(--color-ink) 10%, transparent);
}

.time-left {
  flex: none;
  font-size: 0.75rem;
  color: var(--color-text-secondary);
}

.status-indicator {
  flex: none;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--color-text-secondary);
  min-width: 40px;
  text-align: right;
}

.progress-bar {
  width: 100%;
  height: 4px;
  background: var(--color-border);
  border-radius: 0;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 0;
  transition: width 0.3s ease;
}

.progress-fill.uploading {
  background: var(--color-scope-private);
}

.progress-fill.completed {
  background: var(--color-scope-global);
}

.progress-fill.failed {
  background: var(--color-danger);
}
.locked-bar {
  display: flex;
}
.progress-fill.lock-enc {
  background: var(--color-ink);
  transition: width 0.12s linear;
}
.progress-fill.lock-up {
  background: color-mix(in srgb, var(--color-ink) 45%, transparent);
  transition: width 0.12s linear;
}
.convert-half {
  width: 50%;
  height: 100%;
  overflow: hidden;
  position: relative;
}
.convert-busy {
  position: absolute;
  top: 0;
  height: 100%;
  width: 40%;
  background: var(--color-ink);
  animation: convert-slide 1.1s ease-in-out infinite;
}
@keyframes convert-slide {
  from { left: -40%; }
  to { left: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .convert-busy { animation: none; left: 0; width: 100%; opacity: 0.5; }
}
.lock-steps {
  display: flex;
  gap: 0.75rem;
  margin-top: 4px;
  font-size: 0.6875rem;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}
.lock-steps .on {
  color: var(--color-text-primary);
  font-weight: 600;
}
.lock-steps .done {
  color: var(--color-scope-global);
}
</style>
