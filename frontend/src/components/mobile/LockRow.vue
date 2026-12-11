<script setup>
/** 비밀번호 걸기 행/버튼 + 인라인 비밀번호 입력. [+] 메뉴 행(variant=menu)과 빈 화면 버튼(variant=button)이 같은 잠금 로직을 쓴다 */
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isPrivateScope } from '../../composables/room/useShareScope'
import { useLockState, MIN_LOCK_PASSWORD } from '../../composables/items/useLockState'

const { t } = useI18n()
const props = defineProps({
  scope: { type: String, default: 'ip' },
  variant: { type: String, default: 'menu' },
  /** data-testid 접두어: menu → menu-lock / empty → empty-lock */
  prefix: { type: String, default: 'menu' }
})
const isPrivate = computed(() => isPrivateScope(props.scope))
const lockState = useLockState()
const locked = computed(() => !isPrivate.value && lockState.isLocked(props.scope))
const editing = ref(false)
const pw = ref('')
const err = ref('')
function onRow() {
  if (isPrivate.value) return
  if (locked.value) { lockState.clearLock(props.scope); return }
  editing.value = !editing.value
  err.value = ''
}
async function apply() {
  if (pw.value.length < MIN_LOCK_PASSWORD) { err.value = t('lock.passwordTooShort', { min: MIN_LOCK_PASSWORD }); return }
  try {
    await lockState.setLock(props.scope, pw.value)
    pw.value = ''; editing.value = false; err.value = ''
  } catch { err.value = t('lock.errors.setFailed') }
}
const on = computed(() => locked.value || isPrivate.value)
</script>

<template>
  <div class="contents">
    <button
      type="button"
      :role="variant === 'menu' ? 'menuitem' : undefined"
      :class="variant === 'menu'
        ? 'min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none border-t border-border disabled:opacity-60'
        : 'w-full min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink rounded-none border-2 border-ink bg-transparent disabled:opacity-60'"
      :disabled="isPrivate"
      :aria-pressed="locked ? 'true' : 'false'"
      :data-testid="`${prefix}-lock`"
      @click="onRow"
    >
      <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      <span class="flex-1">{{ t('mobile.addLock') }}</span>
      <span class="px-2 py-0.5 text-xs font-extrabold" :class="on ? 'bg-ink text-on-ink' : 'border border-border text-text-secondary'" :data-testid="`${prefix}-lock-state`">{{ on ? t('mobile.lockOn') : t('mobile.lockOff') }}</span>
    </button>
    <form v-if="editing && !locked && !isPrivate" :class="variant === 'menu' ? 'border-t border-border p-2 flex flex-col gap-2' : 'w-full flex flex-col gap-2'" :data-testid="`${prefix}-lock-form`" @submit.prevent="apply">
      <input v-model="pw" type="password" autocomplete="off" data-1p-ignore data-lpignore="true" class="min-h-[44px] rounded-none border-2 border-ink bg-surface px-3 text-base text-text-primary" :placeholder="t('lock.passwordPlaceholder')" :aria-label="t('lock.passwordPlaceholder')" :data-testid="`${prefix}-lock-password`" />
      <button type="submit" class="min-h-[44px] rounded-none bg-ink text-on-ink font-extrabold text-sm" :data-testid="`${prefix}-lock-apply`">{{ t('lock.apply') }}</button>
      <p v-if="err" class="m-0 text-xs text-primary">{{ err }}</p>
    </form>
  </div>
</template>
