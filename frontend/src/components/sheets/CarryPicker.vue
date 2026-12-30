<script setup>
/** 수락 창 안의 "함께 보낼 글" 목록. 고른 key 배열을 v-model 로 주고받는다 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  /** [{ key, name, old }] 예전 글(old)은 뒤에 모여 있다 */
  items: { type: Array, required: true },
  modelValue: { type: Array, required: true }
})
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()

const allOn = computed(() => props.items.every((x) => props.modelValue.includes(x.key)))
const firstOld = computed(() => props.items.find((x) => x.old)?.key)
const toggleAll = () => emit('update:modelValue', allOn.value ? [] : props.items.map((x) => x.key))
const toggle = (key, on) => emit('update:modelValue', props.items.map((x) => x.key).filter((k) => (k === key ? on : props.modelValue.includes(k))))
</script>

<template>
  <div role="group" aria-labelledby="carry-title" data-testid="carry-picker">
    <div class="mt-3 flex items-center justify-between gap-3">
      <span id="carry-title" class="text-sm font-semibold">{{ t('carry.title') }}</span>
      <button type="button" class="min-h-[44px] shrink-0 bg-transparent text-scope-private text-[13px] font-semibold" data-testid="carry-all" @click="toggleAll">{{ allOn ? t('carry.none') : t('carry.all') }}</button>
    </div>
    <!-- 5줄 반까지 보이고 넘으면 목록만 스크롤한다 (반 줄이 보여 더 있음을 안다) -->
    <ul class="m-0 p-0 list-none border border-border max-h-[min(246px,34vh)] overflow-y-auto overscroll-contain" data-testid="carry-list">
      <template v-for="x in items" :key="x.key">
        <li v-if="x.key === firstOld" class="px-3 pt-2.5 pb-1.5 bg-tint text-xs text-text-secondary border-b border-border" data-testid="carry-old-title">{{ t('carry.old') }}</li>
        <li class="border-b border-border last:border-b-0">
          <label class="flex items-center gap-2.5 min-h-[44px] px-3 cursor-pointer text-sm">
            <input type="checkbox" class="shrink-0 w-5 h-5 m-0 accent-[var(--color-scope-private)]" :checked="modelValue.includes(x.key)" @change="toggle(x.key, $event.target.checked)" />
            <span class="flex-1 min-w-0 truncate" dir="auto">{{ x.name }}</span>
          </label>
        </li>
      </template>
    </ul>
  </div>
</template>
