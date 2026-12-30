<script setup>
import ChevronIcon from '../icons/ChevronIcon.vue'
/** 모바일 빈 방(나 혼자 + 항목 0개) 초대 카드: 공유하기(주 버튼) + QR 보여주기 + 안내 + 다른 네트워크 기기 보기 */
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
defineProps({
  /** 'ip' = 같은 네트워크, 'group' = 그룹 방 */
  mode: { type: String, default: 'ip' },
  otherCount: { type: Number, default: 0 },
  /** 혼자 먼저 보낸 뒤: 제목을 '다른 기기에서 여세요'로 */
  waiting: { type: Boolean, default: false }
})
defineEmits(['share', 'qr', 'others'])
</script>

<template>
  <section class="border-2 border-ink bg-surface p-4 flex flex-col gap-3" data-testid="invite-card" :data-mode="mode">
    <h2 class="m-0 text-base font-extrabold text-ink" data-testid="invite-card-title">{{ waiting ? t('inviteCard.waitingTitle') : t('inviteCard.title') }}</h2>
    <div class="grid grid-cols-2 gap-2">
      <button type="button" class="min-h-[48px] rounded-none bg-primary text-on-accent text-sm font-extrabold" data-testid="invite-card-share" @click="$emit('share')">{{ t('inviteCard.share') }}</button>
      <button type="button" class="min-h-[48px] rounded-none border-2 border-ink bg-surface text-ink text-sm font-extrabold" data-testid="invite-card-qr" @click="$emit('qr')">{{ t('inviteCard.showQr') }}</button>
    </div>
    <p class="m-0 text-xs text-text-secondary leading-relaxed" data-testid="invite-card-hint">{{ mode === 'group' ? t('inviteCard.hintGroup') : t('inviteCard.hintIp') }}</p>
    <button v-if="otherCount > 0" type="button" class="min-h-[44px] -mx-1 px-1 flex items-center gap-1 text-left bg-transparent text-ink text-sm font-bold" data-testid="invite-card-others" @click="$emit('others')">{{ t('inviteCard.otherNetwork', { n: otherCount }) }}<ChevronIcon dir="right" :size="16" /></button>
  </section>
</template>
