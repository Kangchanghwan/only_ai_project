<script setup>
/**
 * 방 이름 바꾸기 시트. 저장하면 방에 있는 모든 기기에 바뀐 이름이 전해진다 (이름은 방 암호로 잠겨 전달).
 * 좁은 화면은 하단 시트, 넓은 화면은 가운데 대화상자. Esc = 닫기.
 */
import { ref, watch, nextTick, computed } from 'vue'
import BaseSheet from '../common/BaseSheet.vue'
import { useI18n } from 'vue-i18n'
import { trapTab } from '../../utils/focusTrap'
import { sanitizeRoomName, ROOM_NAME_MAX } from '../../utils/groupInvite'

const { t } = useI18n()
const props = defineProps({
  open: { type: Boolean, default: false },
  /** 지금 이름 (입력칸 처음 값) */
  name: { type: String, default: '' },
  busy: { type: Boolean, default: false }
})
const emit = defineEmits(['close', 'save'])

const root = ref(null)
const input = ref(null)
const value = ref('')
const clean = computed(() => sanitizeRoomName(value.value))
const canSave = computed(() => !props.busy && clean.value.length > 0)

watch(
  () => props.open,
  async (v) => {
    if (!v) return
    value.value = props.name || ''
    await nextTick()
    input.value?.focus()
    input.value?.select()
  },
  { immediate: true, flush: 'post' }
)

function save() {
  if (canSave.value) emit('save', clean.value)
}
function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  trapTab(event, root.value)
}
</script>

<template>
  <BaseSheet :open="open" overlay-id="room-rename" backdrop-class="fixed inset-0 z-[80] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="room-rename-sheet" @close="emit('close')">
      <form
        ref="root"
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-rename-title"
        class="w-full sm:max-w-sm bg-surface text-text-primary rounded-none border-2 border-ink border-t-4 border-t-scope-private p-5"
        @keydown="onKeydown"
        @submit.prevent="save"
      >
        <h2 id="room-rename-title" class="text-base font-semibold m-0">{{ t('roomList.renameTitle') }}</h2>
        <label class="block mt-4 text-xs font-semibold text-text-secondary" for="room-rename-input">{{ t('roomList.nameLabel') }}</label>
        <input
          id="room-rename-input"
          ref="input"
          v-model="value"
          type="text"
          :maxlength="ROOM_NAME_MAX"
          autocomplete="off"
          class="mt-1 w-full min-h-[44px] px-3 rounded-none border-2 border-ink bg-background text-text-primary text-base"
          data-testid="room-rename-input"
        />
        <p class="m-0 mt-1 text-xs text-text-secondary leading-snug">{{ t('roomList.renameHint', { max: ROOM_NAME_MAX }) }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold" data-testid="room-rename-cancel" @click="emit('close')">{{ t('group.cancel') }}</button>
          <button type="submit" :disabled="!canSave" class="min-h-[44px] px-4 rounded-none bg-scope-private text-on-accent text-sm font-extrabold disabled:opacity-50" data-testid="room-rename-save">{{ t('roomList.save') }}</button>
        </div>
      </form>
  </BaseSheet>
</template>
