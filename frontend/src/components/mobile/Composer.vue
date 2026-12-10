<script setup>
/**
 * 메신저형 한 줄 보내기 입력. 텍스트 전송·파일 업로드는 기존 이벤트(share-text, upload-files)를 그대로 올려 보낸다.
 * [+] 메뉴: 사진·동영상 / 파일 / 비밀번호 걸기(기존 LockChip 재사용)
 */
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { isPrivateScope } from '../../composables/useShareScope'
import LockBar from '../LockBar.vue'
import LockRow from './LockRow.vue'
import { useSendDraft } from './useSendDraft'

const { t } = useI18n()
const props = defineProps({
  scope: { type: String, default: 'ip' },
  disabled: { type: Boolean, default: false },
  note: { type: String, default: '' },
  prefill: { type: String, default: '' },
  /** 입력 내용을 빈 화면 입력과 공유할 때 v-model */
  modelValue: { type: String, default: undefined },
  storageMode: { type: String, default: 'none' }
})
const emit = defineEmits(['share-text', 'upload-files', 'focus-change', 'update:modelValue'])
defineExpose({ openFilePicker: () => fileRef.value?.click() })

const local = ref('')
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
  el.style.height = `${Math.min(el.scrollHeight, 96)}px`
}
watch(draft, () => nextTick(autoGrow))

const { sending, submit } = useSendDraft({ draft, isDisabled: () => props.disabled, send: (p) => emit('share-text', p) })
function onKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit() }
}
function onPick(e) {
  const files = e.target.files
  if (files && files.length) emit('upload-files', Array.from(files))
  e.target.value = ''
  menuOpen.value = false
}
const onDocDown = (e) => { if (menuOpen.value && !e.target.closest?.('[data-composer-menu]')) menuOpen.value = false }
watch(menuOpen, (o) => {
  if (o) document.addEventListener('pointerdown', onDocDown)
  else document.removeEventListener('pointerdown', onDocDown)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocDown))
</script>

<template>
  <div class="shrink-0 relative bg-surface border-t border-border" data-testid="mobile-composer">
    <LockBar v-if="!isPrivate" :scope="scope" :text-locked="storageMode !== 'none'" />
    <p v-if="disabled && note" class="m-0 px-3 pt-2 text-xs text-text-secondary" role="status">{{ note }}</p>

    <div v-if="menuOpen" class="absolute left-2 bottom-full mb-1 z-30 w-64 max-w-[85vw] bg-surface border-2 border-ink flex flex-col" role="menu" data-composer-menu data-testid="composer-menu">
      <button type="button" role="menuitem" class="min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none" data-testid="menu-photo" @click="photoRef?.click()">
        <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="0"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>{{ t('mobile.addPhotoVideo') }}
      </button>
      <button type="button" role="menuitem" class="min-h-[48px] px-3 flex items-center gap-3 text-left text-sm font-bold text-ink hover:bg-tint rounded-none border-t border-border" data-testid="menu-file" @click="fileRef?.click()">
        <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>{{ t('mobile.addFile') }}
      </button>
      <LockRow :scope="scope" variant="menu" prefix="menu" />
    </div>

    <input ref="photoRef" type="file" multiple accept="image/*,video/*" class="sr-only" tabindex="-1" :aria-label="t('mobile.addPhotoVideo')" data-testid="photo-input" @change="onPick" />
    <input ref="fileRef" type="file" multiple class="sr-only" tabindex="-1" :aria-label="t('file.inputLabel')" data-testid="file-input" @change="onPick" />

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
      <textarea
        id="mobile-share-input"
        ref="inputRef"
        v-model="draft"
        rows="1"
        class="flex-1 min-w-0 min-h-[44px] max-h-[96px] resize-none rounded-none border-2 border-ink bg-surface text-text-primary text-base px-3 py-[9px] leading-6 outline-none placeholder:text-text-secondary"
        :placeholder="t('mobile.placeholder')"
        :aria-label="t('mobile.composerLabel')"
        :disabled="disabled"
        data-testid="text-input"
        @keydown="onKeydown"
        @input="autoGrow"
        @focus="emit('focus-change', true)"
        @blur="emit('focus-change', false)"
      ></textarea>
      <button
        type="submit"
        class="shrink-0 min-h-[44px] px-4 rounded-none bg-ink text-on-ink font-extrabold text-sm disabled:opacity-50"
        @mousedown.prevent
        :disabled="disabled || !draft.trim() || sending"
        data-testid="text-share-button"
      >{{ t('file.share') }}</button>
    </form>
  </div>
</template>
