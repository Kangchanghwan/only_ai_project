<script setup>
/**
 * 가이드·블로그의 "바로 고치기" 링크(?edit=doc|photo|video)로 들어왔을 때의 첫 화면.
 * 브라우저는 누르지 않은 파일 고르기 창을 막으므로 "파일 열기"를 한 번 누르게 한다. 파일을 끌어다 놓아도 된다.
 */
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOverlay } from '../../composables/ui/useOverlay'
import { trapTab } from '../../utils/focusTrap'
import { editStartTools } from '../../utils/editStart'
import { isPhone } from '../../utils/isPhone'

const props = defineProps({ tool: { type: String, required: true } })
const emit = defineEmits(['close', 'pick'])
const { t } = useI18n()
useOverlay('edit-start', { open: () => true, onClose: () => emit('close') })

const tool = computed(() => editStartTools(isPhone()).find((x) => x.key === props.tool) || null)
const root = ref(null)
const openBtn = ref(null)
const inputEl = ref(null)
const over = ref(false)
onMounted(() => openBtn.value?.focus())

function take(files) {
  const f = files?.[0]
  if (f) emit('pick', f)
}
function onPick(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  take(files)
}
function onDrop(e) {
  over.value = false
  take(e.dataTransfer?.files)
}
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[65] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="edit-start-sheet" @click.self="emit('close')" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent.stop="onDrop">
      <div
        ref="root"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-start-sheet-title"
        class="w-full sm:max-w-sm bg-surface text-text-primary rounded-none border-2 border-ink p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]"
        :class="over ? 'outline outline-2 outline-dashed outline-ink outline-offset-2' : ''"
        @keydown="trapTab($event, root)"
      >
        <h2 id="edit-start-sheet-title" class="text-lg font-extrabold text-ink m-0">{{ tool ? t(tool.label) : t('editStart.video') }}</h2>
        <p v-if="tool" class="m-0 mt-1 text-sm text-text-primary">{{ t(tool.hint) }}</p>
        <p class="m-0 mt-3 text-sm text-text-secondary leading-relaxed" data-testid="edit-start-sheet-desc">{{ tool ? t('editStart.privacy') : t('editStart.videoPc') }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="min-h-[44px] px-4 rounded-none border-2 border-ink bg-surface text-ink text-sm font-bold" data-testid="edit-start-sheet-close" @click="emit('close')">{{ t('group.close') }}</button>
          <button v-if="tool" ref="openBtn" type="button" class="min-h-[44px] px-5 rounded-none bg-primary text-on-accent text-sm font-extrabold" data-testid="edit-start-sheet-open" @click="inputEl?.click()">{{ t('editStart.openFile') }}</button>
        </div>
        <input ref="inputEl" type="file" class="sr-only" tabindex="-1" aria-hidden="true" :accept="tool?.accept || undefined" data-testid="edit-start-sheet-input" @change="onPick" />
      </div>
    </div>
  </Teleport>
</template>
