<script setup>
/**
 * 메신저형 한 줄 보내기 입력. 텍스트 전송·파일 업로드는 기존 이벤트(share-text, upload-files)를 그대로 올려 보낸다.
 * [+] 메뉴: 사진·동영상 / 파일. 줄 구성: [+] [잠금] [입력칸] [보내기]. 잠금 버튼은 같은 네트워크·전체 공유에서만(1:1·그룹 방은 이미 잠겨 있다)
 */
import { ref, computed, watch, nextTick, onBeforeUnmount, inject } from 'vue'
import { useFolderStore } from '../../stores/folder'
import { useEventListener } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { isPrivateScope } from '../../composables/room/useShareScope'
import LockBar from '../items/LockBar.vue'
import { trackEvent } from '../../utils/analytics'
import { useLockState, MIN_LOCK_PASSWORD } from '../../composables/items/useLockState'
import { useSendDraft } from './useSendDraft'
import { useLiveDraft } from '../../composables/ui/useLiveDraft'
import { FOLDER_SHARE_KEY } from '../../utils/folderShareContext'

const { t } = useI18n()
const props = defineProps({
  scope: { type: String, default: 'ip' },
  disabled: { type: Boolean, default: false },
  note: { type: String, default: '' },
  /** 연결이 끊긴 안내처럼 눈에 띄어야 할 때 */
  noteStrong: { type: Boolean, default: false },
  prefill: { type: String, default: '' },
  /** 입력 내용을 빈 화면 입력과 공유할 때 v-model */
  modelValue: { type: String, default: undefined },
  storageMode: { type: String, default: 'none' }
})
const emit = defineEmits(['share-text', 'upload-files', 'focus-change', 'update:modelValue'])
defineExpose({ openFilePicker: () => fileRef.value?.click() })

const local = ref('')
// 폴더 공유(실험 플래그 뒤): 데스크톱 TextShareBox의 ▾ 메뉴와 같은 조건·동작
const folderShare = inject(FOLDER_SHARE_KEY, null) ?? useFolderStore().folderShare
const folderOn = computed(() => !!folderShare && !!folderShare.enabled?.value)
const folderAvail = computed(() => (folderShare ? folderShare.scopeAvailability(props.scope) : 'off'))
const folderBusy = computed(() => !!folderShare && (folderShare.state.value === 'scanning' || folderShare.state.value === 'pending'))
const folderReason = computed(() => (folderAvail.value === 'global' ? t('folderShare.reasonGlobal') : folderAvail.value === 'private' ? t('folderShare.reasonPrivate') : ''))
function startFolder() {
  if (folderAvail.value !== 'ok' || folderBusy.value) return
  menuOpen.value = false
  folderShare.begin()
}
const draft = computed({
  get: () => (props.modelValue !== undefined ? props.modelValue : local.value),
  set: (v) => { local.value = v; emit('update:modelValue', v) }
})
const menuOpen = ref(false)
const inputRef = ref(null)
const photoRef = ref(null)
const fileRef = ref(null)
const isPrivate = computed(() => isPrivateScope(props.scope))
watch(() => props.prefill, async (v) => {
  if (!v || draft.value.trim()) return
  draft.value = v
  await nextTick()
  autoGrow()
}, { immediate: true })

function autoGrow() {
  const el = inputRef.value
  if (!el) return
  el.style.height = 'auto'
  // border-box라 위아래 테두리(2px×2)를 더해야 한 줄이 버튼(44px)과 같은 높이가 된다
  el.style.height = `${Math.min(el.scrollHeight + 4, 96)}px`
}
watch(draft, () => nextTick(autoGrow))

const live = useLiveDraft(draft)
const { sending, submit } = useSendDraft({ draft, isDisabled: () => props.disabled, send: (p) => emit('share-text', p), onSent: live.markSent })
function onKeydown(e) {
  if (e.key !== 'Enter') return
  // 한글 등 조합 중(IME)의 Enter는 글자 확정이므로 보내지 않는다
  if (e.isComposing || e.keyCode === 229) return
  // Enter = 보내기, Shift+Enter = 줄바꿈 (Ctrl/Cmd+Enter도 보낸다)
  if (e.shiftKey && !e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  submit()
}
function onPick(e) {
  const files = e.target.files
  if (files && files.length) emit('upload-files', Array.from(files))
  e.target.value = ''
  menuOpen.value = false
}
const onDocDown = (e) => { if (menuOpen.value && !e.target.closest?.('[data-composer-menu]')) menuOpen.value = false }
// 비밀번호 잠금이 켜지면 [+] 메뉴를 닫아, 잠금 상태 줄과 알림이 메뉴에 겹치지 않게 한다
const lockStateRef = useLockState()
watch(() => lockStateRef.isLocked(props.scope), (on) => { if (on) menuOpen.value = false })
// 잠금 버튼: 꺼짐 → 비밀번호 입력줄 열기, 켜짐 → 끄기 (켜진 동안 위에 LockBar 상태 줄)
const locked = computed(() => !isPrivate.value && lockStateRef.isLocked(props.scope))
const lockEditing = ref(false)
const lockPw = ref('')
const lockErr = ref('')
const lockBusy = computed(() => !!lockStateRef.busy?.[props.scope])
function onLockButton() {
  if (isPrivate.value || props.disabled) return
  menuOpen.value = false
  if (locked.value) {
    lockStateRef.clearLock(props.scope)
    trackEvent('lock_toggle', { on: false, scope: props.scope })
    return
  }
  lockEditing.value = !lockEditing.value
  lockErr.value = ''
}
async function applyLock() {
  if (lockPw.value.length < MIN_LOCK_PASSWORD) { lockErr.value = t('lock.passwordTooShort', { min: MIN_LOCK_PASSWORD }); return }
  try {
    await lockStateRef.setLock(props.scope, lockPw.value)
    trackEvent('lock_toggle', { on: true, scope: props.scope })
    lockPw.value = ''; lockEditing.value = false; lockErr.value = ''
  } catch { lockErr.value = t('lock.errors.setFailed') }
}
function cancelLock() { lockEditing.value = false; lockPw.value = ''; lockErr.value = '' }
watch(() => props.scope, () => { lockEditing.value = false; lockPw.value = ''; lockErr.value = '' })
useEventListener(() => (menuOpen.value ? document : null), 'pointerdown', onDocDown)
</script>

<template>
  <div class="shrink-0 relative bg-surface border-t border-border" data-testid="mobile-composer">
    <LockBar v-if="!isPrivate" :scope="scope" :text-locked="storageMode !== 'none'" />
    <p v-if="note" class="m-0 px-3 pt-2" :class="noteStrong ? 'text-sm font-bold text-text-primary' : 'text-xs text-text-secondary'" role="status" data-testid="composer-note">{{ note }}</p>

    <div v-if="menuOpen" class="absolute left-2 bottom-full mb-1 z-[60] w-64 max-w-[85vw] bg-surface border-2 border-ink flex flex-col" role="menu" data-composer-menu data-testid="composer-menu">
      <button type="button" role="menuitem" class="min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none" data-testid="menu-photo" @click="photoRef?.click()">
        <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="0"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>{{ t('mobile.addPhotoVideo') }}
      </button>
      <button type="button" role="menuitem" class="min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none border-t border-border" data-testid="menu-file" @click="fileRef?.click()">
        <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>{{ t('mobile.addFile') }}
      </button>
      <button v-if="folderOn" type="button" role="menuitem" class="min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none border-t border-border disabled:opacity-50" :disabled="folderAvail !== 'ok' || folderBusy" data-testid="menu-folder" @click="startFolder">
        <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>{{ t('folderShare.menuFolder') }}
      </button>
      <p v-if="folderOn && folderReason" class="m-0 px-3 pb-2 text-xs text-text-secondary" data-testid="menu-folder-reason">{{ folderReason }}</p>
    </div>

    <input ref="photoRef" type="file" multiple accept="image/*,video/*" class="sr-only" tabindex="-1" aria-hidden="true" :aria-label="t('mobile.addPhotoVideo')" data-testid="photo-input" @change="onPick" />
    <input ref="fileRef" type="file" multiple class="sr-only" tabindex="-1" aria-hidden="true" :aria-label="t('file.inputLabel')" data-testid="file-input" @change="onPick" />

    <form v-if="lockEditing && !locked && !isPrivate" class="flex flex-col gap-2 px-2 pt-2" data-testid="lock-form" @submit.prevent="applyLock">
      <div class="flex gap-2">
        <input v-model="lockPw" type="password" autocomplete="off" data-1p-ignore data-lpignore="true" class="flex-1 min-w-0 min-h-[44px] rounded-none border-2 border-ink bg-surface px-3 text-base text-text-primary" :placeholder="t('lock.passwordPlaceholder')" :aria-label="t('lock.passwordPlaceholder')" data-testid="lock-password" />
        <button type="submit" class="shrink-0 min-h-[44px] px-4 rounded-none bg-ink text-on-ink font-extrabold text-sm disabled:opacity-50" :disabled="lockBusy || lockPw.length < MIN_LOCK_PASSWORD" data-testid="lock-apply">{{ t('lock.apply') }}</button>
        <button type="button" class="shrink-0 min-h-[44px] px-3 rounded-none bg-transparent text-text-secondary text-sm underline" data-testid="lock-cancel" @click="cancelLock">{{ t('notification.cancel') }}</button>
      </div>
      <p class="m-0 text-xs" :class="lockErr ? 'text-primary' : 'text-text-secondary'" data-testid="lock-form-hint">{{ lockErr || t('lock.chipHint') }}</p>
    </form>

    <form class="flex items-end gap-2 p-2" data-testid="mobile-compose-form" @submit.prevent="submit">
      <button
        type="button"
        class="shrink-0 w-11 h-11 rounded-none bg-primary text-on-accent text-2xl font-extrabold leading-none flex items-center justify-center"
        :aria-label="t('mobile.addMenu')"
        :aria-expanded="menuOpen"
        aria-haspopup="menu"
        data-composer-menu
        data-testid="composer-plus"
        @click="menuOpen = !menuOpen"
      >+</button>
      <div v-if="!isPrivate" class="relative shrink-0">
        <button
          type="button"
          class="w-11 h-11 rounded-none flex items-center justify-center disabled:opacity-50"
          :class="locked ? 'bg-lock text-[#0B1F4D]' : 'bg-transparent border border-text-primary text-text-primary'"
          :aria-label="t('lock.chipStart')"
          :aria-pressed="locked ? 'true' : 'false'"
          :disabled="disabled"
          data-testid="composer-lock"
          @click="onLockButton"
        >
          <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="0"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </button>
      </div>
      <textarea
        id="mobile-share-input"
        ref="inputRef"
        :value="draft"
        rows="1"
        class="flex-1 min-w-0 min-h-[44px] max-h-[96px] resize-none rounded-none border-2 border-ink bg-surface text-text-primary text-base px-3 py-[8px] leading-6 outline-none placeholder:text-text-secondary"
        :placeholder="t('mobile.placeholder')"
        :aria-label="t('mobile.composerLabel')"
        :disabled="disabled"
        data-testid="text-input"
        v-bind="live.handlers"
        @keydown="onKeydown"
        @input="autoGrow"
        @focus="emit('focus-change', true)"
        @blur="emit('focus-change', false)"
      ></textarea>
      <button
        type="submit"
        class="shrink-0 min-h-[44px] px-4 rounded-none font-extrabold text-sm disabled:opacity-50"
        :class="locked ? 'bg-lock text-[#0B1F4D]' : 'bg-ink text-on-ink'"
        @mousedown.prevent
        :disabled="disabled || !draft.trim() || sending"
        data-testid="text-share-button"
      >{{ t('mobile.send') }}</button>
    </form>
  </div>
</template>
