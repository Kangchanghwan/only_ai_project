<script setup>
import ChevronIcon from '../icons/ChevronIcon.vue'
/** 설정: 내 이름·다시 뽑기, 도착 알림, 앱 설치, 사용법, 언어·테마, 링크 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import AnimalAvatar from '../devices/AnimalAvatar.vue'
import NavIcon from './NavIcon.vue'
import LanguageSelector from '../../layouts/LanguageSelector.vue'
import ThemeToggleButton from '../../layouts/ThemeToggleButton.vue'
import InstallGuideSheet from '../sheets/InstallGuideSheet.vue'
import { identityName, isValidIdentity } from '../../utils/identity'
import { usePush } from '../../composables/ui/usePush'
import { useNotification } from '../../composables/ui/useNotification'
import { usePWAInstall, isIOS, isStandalone } from '../../composables/ui/usePWAInstall'
import { trackEvent } from '../../utils/analytics'
import { FEEDBACK_FORM_URL } from '../../constants/feedback.js'

const { t } = useI18n()
const props = defineProps({
  myIdentity: { type: Object, default: null },
  rerollAvailableAt: { type: Number, default: 0 }
})
const emit = defineEmits(['reroll', 'open-help'])

const myName = computed(() => (isValidIdentity(props.myIdentity) ? identityName(props.myIdentity, t) : ''))
let rerollClicked = false
function onReroll() { rerollClicked = true; emit('reroll') }
// 다시 뽑은 뒤 새 이름을 알려 준다
watch(() => props.myIdentity, (id, old) => {
  if (!rerollClicked || !isValidIdentity(id)) return
  if (old && identityName(old, t) === identityName(id, t)) return
  rerollClicked = false
  notification.showSuccess(t('mobile.rerolled', { name: identityName(id, t) }))
})
const nowMs = ref(Date.now())
let rerollTimer = null
watch(() => props.rerollAvailableAt, (at) => {
  clearInterval(rerollTimer); rerollTimer = null
  nowMs.value = Date.now()
  if (at > nowMs.value) rerollTimer = setInterval(() => { nowMs.value = Date.now(); if (nowMs.value >= at) { clearInterval(rerollTimer); rerollTimer = null } }, 1000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(rerollTimer))
const rerollWait = computed(() => props.rerollAvailableAt > nowMs.value)

const push = usePush()
const notification = useNotification()
const pushBusy = ref(false)
async function onPushToggle() {
  if (pushBusy.value) return
  pushBusy.value = true
  try {
    if (push.enabled.value) {
      await push.disable()
      notification.showInfo(t('arrival.pushDisabled'))
    } else {
      const r = await push.enable()
      if (r.ok) notification.showSuccess(t('arrival.pushEnabled'))
      else if (r.reason === 'error') notification.showError(t('arrival.pushError'))
    }
  } finally {
    pushBusy.value = false
  }
}

const { canInstall, isInstalled, promptInstall } = usePWAInstall()
const ios = isIOS()
const showInstall = computed(() => !isInstalled.value && !isStandalone() && (canInstall.value || ios))
const guideOpen = ref(false)
function onInstall() {
  if (canInstall.value) promptInstall()
  else if (ios) { trackEvent('pwa_install_click', { platform: 'ios_guide' }); guideOpen.value = true }
}

const rowBtn = 'w-full min-h-[52px] px-3 flex items-center justify-between gap-3 text-left rounded-none bg-surface border-b border-border text-ink font-bold text-sm'
</script>

<template>
  <div class="flex flex-col" data-testid="settings-tab">
    <h1 class="m-0 px-4 min-h-[52px] flex items-center gap-2 text-base font-extrabold text-ink border-b border-border" data-testid="page-title"><NavIcon name="settings" data-testid="header-icon" />{{ t('mobile.navSettings') }}</h1>
    <section class="px-3 py-4 border-b border-border" data-testid="settings-name">
      <h2 class="m-0 mb-2 text-xs font-extrabold text-text-secondary">{{ t('mobile.settingsName') }}</h2>
      <div class="flex items-center gap-3">
        <AnimalAvatar v-if="isValidIdentity(myIdentity)" :identity="myIdentity" size="md" />
        <div class="flex-1 min-w-0">
          <p class="m-0 font-extrabold text-ink truncate">{{ myName }}</p>
          <p class="m-0 text-xs text-text-secondary">{{ t('mobile.settingsNameHint') }}</p>
          <p class="m-0 text-xs text-text-secondary" data-testid="reroll-hint">{{ t('mobile.rerollHint') }}</p>
        </div>
        <button type="button" class="shrink-0 min-h-[44px] px-3 rounded-none border-2 border-ink bg-surface text-ink font-bold text-sm disabled:opacity-50" :disabled="rerollWait" :title="t('identity.rerollTitle')" data-testid="settings-reroll" @click="onReroll">{{ t('identity.reroll') }}</button>
      </div>
    </section>

    <button v-if="push.supported.value" type="button" :class="rowBtn" :disabled="pushBusy || push.permission.value === 'denied'" :title="push.permission.value === 'denied' ? t('arrival.pushBlockedHint') : undefined" :aria-pressed="push.enabled.value ? 'true' : 'false'" data-testid="settings-push" @click="onPushToggle">
      <span>{{ t('mobile.settingsNotify') }}</span>
      <span class="px-2 py-1 text-xs font-extrabold" :class="push.enabled.value ? 'bg-ink text-on-ink' : 'border border-border text-text-secondary'">{{ push.permission.value === 'denied' ? t('arrival.pushBlocked') : push.enabled.value ? t('arrival.pushOn') : t('arrival.pushEnable') }}</span>
    </button>
    <p v-if="push.supported.value && push.permission.value === 'denied'" class="m-0 px-3 pb-3 text-xs text-text-secondary" data-testid="settings-push-blocked">{{ t('arrival.pushBlockedHint') }}</p>
    <button v-if="showInstall" type="button" :class="rowBtn" data-testid="settings-install" @click="onInstall"><span>{{ t('pwa.installLabel') }}</span><ChevronIcon dir="right" :size="18" /></button>
    <button type="button" :class="rowBtn" data-testid="settings-help" @click="emit('open-help')"><span>{{ t('mobile.settingsHowTo') }}</span><ChevronIcon dir="right" :size="18" /></button>

    <section class="px-3 py-4 border-b border-border flex flex-col gap-3" data-testid="settings-display">
      <h2 class="m-0 text-xs font-extrabold text-text-secondary">{{ t('mobile.settingsLanguage') }}</h2>
      <LanguageSelector />
      <div class="flex items-center justify-between gap-3" data-testid="settings-theme">
        <span class="text-sm font-bold text-ink">{{ t('mobile.theme') }}</span>
        <ThemeToggleButton />
      </div>
    </section>

    <section class="px-3 py-4 flex flex-wrap gap-x-4 gap-y-2 text-sm" data-testid="settings-links">
      <a class="text-ink font-bold underline min-h-[32px]" href="https://github.com/Kangchanghwan/only_ai_project/blob/master/PRIVACY.md" target="_blank" rel="noopener noreferrer">{{ t('footer.privacyPolicy') }}</a>
      <a class="text-ink font-bold underline min-h-[32px]" :href="FEEDBACK_FORM_URL" target="_blank" rel="noopener noreferrer" data-testid="settings-feedback" @click="trackEvent('feedback_click')">{{ t('footer.feedback') }}</a>
      <a class="text-ink font-bold underline min-h-[32px]" href="https://github.com/Kangchanghwan/only_ai_project" target="_blank" rel="noopener noreferrer">{{ t('footer.sourceOnGitHub') }}</a>
    </section>
    <InstallGuideSheet :is-open="guideOpen" @close="guideOpen = false" />
  </div>
</template>
