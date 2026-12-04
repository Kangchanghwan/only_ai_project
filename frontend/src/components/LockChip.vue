<script setup>
/**
 * 업로드 영역의 비밀번호 잠금 칩. 범위(ip/global)별로 이번 접속 동안만 유지된다.
 * 꺼져 있을 때는 작은 버튼 하나뿐이라 평소 흐름의 클릭 수는 늘지 않는다.
 */
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { trackEvent } from '../utils/analytics'
import { useLockState, MIN_LOCK_PASSWORD } from '../composables/useLockState'

const { t } = useI18n()
const props = defineProps({ scope: { type: String, default: 'ip' } })
const lockState = useLockState()
// 입력 줄이 열려 있는 동안 도구 줄이 줄바꿈을 허용하도록 부모에게 알린다 (좁은 화면에서 입력 줄이 잘리지 않게)
const emit = defineEmits(['editing'])

const editing = ref(false)
const password = ref('')
const error = ref('')
const inputRef = ref(null)

const locked = computed(() => lockState.isLocked(props.scope))
const busy = computed(() => lockState.busy[props.scope])

async function startEdit() {
  editing.value = true
  error.value = ''
  password.value = ''
  await nextTick()
  inputRef.value?.focus()
}

function cancelEdit() {
  editing.value = false
  password.value = ''
  error.value = ''
}

async function apply() {
  if (busy.value) return
  if (password.value.length < MIN_LOCK_PASSWORD) {
    error.value = t('lock.passwordTooShort', { min: MIN_LOCK_PASSWORD })
    return
  }
  try {
    await lockState.setLock(props.scope, password.value)
    trackEvent('lock_toggle', { on: true, scope: props.scope })
    cancelEdit()
  } catch {
    error.value = t('lock.errors.setFailed')
  }
}

watch(() => editing.value && !locked.value, (v) => emit('editing', v))
onBeforeUnmount(() => emit('editing', false))

// 잠금 줄의 '다시 잠그기'가 입력창을 열어 달라고 요청하면 연다
watch(() => lockState.editRequest[props.scope], (n, o) => {
  if (n !== o && !locked.value) startEdit()
})
</script>

<template>
  <button v-if="locked" type="button" class="min-h-[44px] min-w-[44px] justify-center px-2.5 sm:px-4 whitespace-nowrap rounded-none border-2 text-sm font-bold inline-flex items-center gap-2 border-scope-global bg-scope-global text-on-accent hover:opacity-90" data-testid="lock-chip-on" :aria-label="t('lock.chipLocked')" :title="t('lock.chipLocked')" @click="lockState.requestOff(scope)">
    <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>{{ t('lock.chipLocked') }}</span>
  </button>
  <div v-else class="lock-chip-wrap" :class="{ 'is-editing': editing && !locked }" data-testid="lock-chip" @click.stop>
    <form v-if="editing" class="lock-form" @submit.prevent="apply">
      <input
        ref="inputRef"
        v-model="password"
        type="password"
        autocomplete="off"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore
        :placeholder="t('lock.passwordPlaceholder')"
        :aria-label="t('lock.passwordPlaceholder')"
        data-testid="lock-password"
        @keydown.esc.prevent="cancelEdit"
      />
      <button type="submit" class="lock-apply" :disabled="busy || password.length < MIN_LOCK_PASSWORD" data-testid="lock-apply">{{ busy ? t('lock.settingUp') : t('lock.apply') }}</button>
      <button type="button" class="lock-link" @click="cancelEdit">{{ t('notification.cancel') }}</button>
      <p class="lock-hint" :class="{ err: !!error }">{{ error || t('lock.chipHint') }}</p>
    </form>
    <button v-else type="button" class="min-h-[44px] min-w-[44px] justify-center px-2.5 sm:px-4 whitespace-nowrap rounded-none border-2 text-sm font-bold inline-flex items-center gap-2 border-scope-global bg-transparent text-scope-global hover:bg-scope-global-tint" data-testid="lock-start" :aria-label="t('lock.chipStart')" :title="t('lock.chipStart')" @click="startEdit">
      <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      <span class="hidden sm:inline">{{ t('lock.chipStart') }}</span><span class="sm:hidden">{{ t('lock.chipShort') }}</span>
    </button>
  </div>
</template>

<style scoped>
.lock-chip-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 0.375rem;
  cursor: default;
}
/* 비밀번호 입력 중에는 도구 줄 아래 한 줄을 전부 쓴다 */
.lock-chip-wrap.is-editing {
  flex-basis: 100%;
  order: 99;
}
.lock-link {
  min-height: 32px;
  padding: 0 0.5rem;
  background: transparent;
  border: 0;
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  text-decoration: underline;
  cursor: pointer;
}
.lock-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 0.375rem;
  width: 100%;
  max-width: 28rem;
}
.lock-form input {
  flex: 1 1 10rem;
  min-width: 0;
  min-height: 36px;
  padding: 0 0.625rem;
  border-radius: 0;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-text-primary);
  font-size: 0.8125rem;
}
.lock-apply {
  min-height: 36px;
  padding: 0 0.875rem;
  border-radius: 0;
  border: 0;
  background: var(--color-ink);
  color: var(--color-on-ink);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}
.lock-apply:disabled {
  opacity: 0.6;
}
.lock-hint {
  flex-basis: 100%;
  margin: 0;
  font-size: 0.6875rem;
  color: var(--color-text-secondary);
}
.lock-hint.err {
  color: var(--color-danger);
}
</style>
