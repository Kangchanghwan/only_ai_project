<script setup>
/**
 * 그림 코드 보여 주기 (방에 있는 기기). 큰 그림 타일 4개 + 이름 줄 + 남은 시간 + "새 코드" + 승인 요청 카드.
 * 상태는 부모가 createCodeHost()의 ref를 내려 준다. 이 컴포넌트는 화면 연결 전(1단계)이라 어디에도 붙어 있지 않다.
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import PairPeerAvatar from './PairPeerAvatar.vue'
import { pictureOf, pictureKey, codeToDigits } from '../utils/pictureCode'
import { isValidIdentity, identityName, deviceAndBrowser } from '../utils/identity'

const { t } = useI18n()
const props = defineProps({
  /** 그림 인덱스 4개 또는 null(여는 중) */
  code: { type: Array, default: null },
  /** 코드 만료 시각 (epoch ms) */
  expiresAt: { type: Number, default: 0 },
  /** 맨 앞 승인 요청 { sessionId, from } 또는 null */
  request: { type: Object, default: null },
  /** 승인 대기 중인 요청 수 */
  requestCount: { type: Number, default: 0 },
  /** 'picture'(그림 타일) | 'terminal'(리눅스 터미널에서 칠 숫자 명령. 같은 코드를 숫자로 적는다) */
  mode: { type: String, default: 'picture' }
})
const emit = defineEmits(['renew', 'decide', 'copy-command'])

const isTerminal = computed(() => props.mode === 'terminal')
/** 사람이 치는 한 줄: 설치 + 방 입장 (코드는 일회용·5분) */
const command = computed(() => (props.code ? `curl -fsSL clipboardapp.org/c | sh -s ${codeToDigits(props.code)}` : ''))

/** 상자를 누르면 복사(실제 복사는 부모가 한다). 2초 동안 '복사됨' */
const copied = ref(false)
let copiedTimer = null
function copyCommand() {
  if (!command.value) return
  emit('copy-command', command.value)
  copied.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copied.value = false }, 2000)
}
onBeforeUnmount(() => { if (copiedTimer) clearTimeout(copiedTimer) })

const now = ref(Date.now())
let timer = null
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

const tiles = computed(() =>
  (props.code || []).map((index) => ({ index, ...pictureOf(index), name: t(pictureKey(index)) }))
)
const tileState = ref({})
const markTile = (i, s) => { tileState.value = { ...tileState.value, [i]: s } }
const namesLine = computed(() => tiles.value.map((x) => x.name).join(' · '))
const leftSec = computed(() => Math.max(0, Math.ceil((props.expiresAt - now.value) / 1000)))
const leftText = computed(() => t('code.expiresIn', { min: Math.floor(leftSec.value / 60), sec: leftSec.value % 60 }))

const from = computed(() => props.request?.from || null)
const reqName = computed(() => (from.value && isValidIdentity(from.value.identity) ? identityName(from.value.identity, t) : t('pair.unknownDevice')))
const reqDevice = computed(() => (from.value ? deviceAndBrowser(from.value, t) : ''))
</script>

<template>
  <div data-testid="picture-code-show">
    <p class="m-0 text-sm font-semibold text-text-primary text-center" data-testid="picture-code-title">{{ isTerminal ? t('code.terminalTitle') : t('code.showTitle') }}</p>
    <div v-if="isTerminal" class="mt-3" data-testid="terminal-code">
      <!-- 명령 상자 자체가 복사 버튼: 오른쪽 안의 아이콘·'눌러서 복사'로 누르면 복사된다는 것을 보여 주고, 누르면 '복사됨'으로 바뀐다 -->
      <button
        type="button"
        class="group w-full flex items-center gap-3 p-3 rounded-none bg-background border-2 text-left transition-colors disabled:opacity-50 disabled:cursor-default cursor-pointer"
        :class="copied ? 'border-ink bg-tint' : 'border-border hover:border-ink hover:bg-tint'"
        :disabled="!command"
        :aria-label="t('code.terminalCopy') + ': ' + command"
        data-testid="terminal-code-command"
        @click="copyCommand"
      >
        <code class="flex-1 min-w-0 font-mono text-[13px] leading-6 text-text-primary whitespace-nowrap overflow-x-auto" data-testid="terminal-code-text">{{ command || '…' }}</code>
        <span
          class="shrink-0 flex items-center gap-1 pl-3 border-l border-border text-xs font-bold"
          :class="copied ? 'text-ink' : 'text-text-secondary group-hover:text-ink'"
          aria-hidden="true"
          data-testid="terminal-code-copy"
        >
          <svg v-if="copied" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><path d="M20 6 9 17l-5-5" /></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4"><rect x="9" y="9" width="12" height="12" rx="1" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
          {{ copied ? t('code.terminalCopiedShort') : t('code.terminalCopyHint') }}
        </span>
      </button>
    </div>
    <div v-else-if="tiles.length === 4" class="mt-3 grid grid-cols-4 gap-2" data-testid="picture-code-tiles">
      <div
        v-for="(tile, i) in tiles"
        :key="i"
        role="img"
        :aria-label="tile.name"
        class="relative aspect-square bg-background border border-border rounded-none p-2 flex items-center justify-center"
        data-testid="picture-code-tile"
      >
        <span v-if="tileState[i] === 'failed'" class="text-sm font-semibold text-text-primary text-center" data-testid="picture-code-tile-label">{{ tile.name }}</span>
        <template v-else>
          <img
            :src="tile.src" alt="" draggable="false"
            class="w-full h-full object-contain select-none transition-opacity"
            :class="tileState[i] === 'loaded' ? 'opacity-100' : 'opacity-0 absolute'"
            @load="markTile(i, 'loaded')" @error="markTile(i, 'failed')"
          />
          <span v-if="!tileState[i]" class="inline-block w-5 h-5 rounded-none border-2 border-scope-private border-t-transparent animate-spin" aria-hidden="true" data-testid="picture-code-tile-spinner"></span>
        </template>
      </div>
    </div>
    <div v-else class="mt-3 grid grid-cols-4 gap-2" aria-hidden="true" data-testid="picture-code-skeleton">
      <div v-for="i in 4" :key="i" class="aspect-square bg-background border border-border rounded-none animate-pulse"></div>
    </div>
    <p v-if="!isTerminal" class="m-0 mt-3 text-base font-semibold text-center text-text-primary" data-testid="picture-code-names">{{ namesLine }}</p>
    <div class="mt-2 flex items-center justify-between gap-3">
      <span class="text-xs text-text-secondary" role="timer" data-testid="picture-code-left">{{ code ? leftText : '' }}</span>
      <button
        type="button"
        class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
        data-testid="picture-code-renew"
        @click="emit('renew')"
      >{{ t('code.renew') }}</button>
    </div>

    <div
      v-if="request"
      role="alertdialog"
      aria-live="polite"
      :aria-label="t('code.requestTitle', { name: reqName })"
      class="mt-4 rounded-none border border-border border-t-4 border-t-scope-private bg-background p-4"
      data-testid="picture-code-request"
    >
      <div class="flex items-center gap-3 min-w-0">
        <PairPeerAvatar :device="from" />
        <div class="min-w-0 flex-1">
          <div class="text-sm font-semibold truncate" data-testid="picture-code-request-title">{{ t('code.requestTitle', { name: reqName }) }}</div>
          <div class="text-xs text-text-secondary truncate" data-testid="picture-code-request-device">{{ t('code.requestDevice', { device: reqDevice }) }}</div>
        </div>
      </div>
      <div class="mt-3 flex gap-2 justify-end">
        <button
          type="button"
          class="min-h-[44px] px-4 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
          data-testid="picture-code-reject"
          @click="emit('decide', false)"
        >{{ t('code.reject') }}</button>
        <button
          type="button"
          class="min-h-[44px] px-4 rounded-none bg-scope-private text-on-accent text-sm font-semibold"
          data-testid="picture-code-approve"
          @click="emit('decide', true)"
        >{{ t('code.approve') }}</button>
      </div>
    </div>
  </div>
</template>
