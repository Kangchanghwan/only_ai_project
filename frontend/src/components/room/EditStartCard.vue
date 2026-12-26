<script setup>
/**
 * 혼자 있을 때 보이는 편집 시작 카드: 방에 올리지 않은 이 기기의 파일을 골라 바로 편집기로 연다.
 * 버튼은 파일 고르기만 하고, 여는 일은 부모(handleEditLocal)가 맡는다. 고른 파일은 전송되지 않는다.
 */
import { ref, computed, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { editStartTools } from '../../utils/editStart'
import { isPhone } from '../../utils/isPhone'

defineProps({
  /** 'side' = 초대 패널 옆(버튼 세로, 설명 있음) | 'below' = 입력 상자 아래(버튼 가로) */
  layout: { type: String, default: 'below' }
})
const emit = defineEmits(['pick'])
const { t } = useI18n()
const tools = computed(() => editStartTools(isPhone()))
const inputEl = ref(null)
const accept = ref('')

async function choose(tool) {
  accept.value = tool.accept
  await nextTick()
  inputEl.value?.click()
}
function onPick(e) {
  const f = e.target.files?.[0]
  e.target.value = '' // 같은 파일을 다시 골라도 change 가 오게 한다
  if (f) emit('pick', f)
}
</script>

<template>
  <section
    class="border border-border bg-surface"
    :class="layout === 'side' ? 'p-6 flex flex-col justify-center' : 'p-4'"
    aria-labelledby="edit-start-title"
    data-testid="edit-start-card"
    :data-layout="layout"
  >
    <h2 id="edit-start-title" class="m-0 font-extrabold text-ink" :class="layout === 'side' ? 'text-base' : 'text-sm'">{{ t('editStart.title') }}</h2>
    <p class="m-0 mt-1 text-xs text-text-secondary leading-relaxed">{{ t('editStart.desc') }}</p>
    <div class="mt-3" :class="layout === 'side' ? 'flex flex-col gap-2' : 'flex gap-2'">
      <button
        v-for="tool in tools"
        :key="tool.key"
        type="button"
        class="min-w-0 rounded-none border border-ink bg-surface text-ink hover:bg-tint"
        :class="layout === 'side' ? 'min-h-[56px] px-4 py-2 text-left' : 'flex-1 min-h-[44px] px-2 text-center'"
        :data-testid="'edit-start-' + tool.key"
        @click="choose(tool)"
      >
        <span class="block text-sm font-bold">{{ t(tool.label) }}</span>
        <span v-if="layout === 'side'" class="block mt-0.5 text-xs text-text-secondary">{{ t(tool.hint) }}</span>
      </button>
    </div>
    <input ref="inputEl" type="file" class="sr-only" tabindex="-1" aria-hidden="true" :accept="accept || undefined" data-testid="edit-start-input" @change="onPick" />
  </section>
</template>
