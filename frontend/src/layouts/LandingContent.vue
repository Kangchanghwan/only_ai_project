<script setup>
/**
 * 검색엔진과 첫 방문자를 위한 설명 섹션. 도구 아래에 렌더링되며 프리렌더 HTML에 포함된다.
 *
 * 카피의 언어는 앱 로케일이 아니라 copyLocaleFor() 규칙을 따른다.
 * Googlebot은 navigator.language='en-US' + 빈 localStorage로 '/'를 렌더링하므로,
 * 앱 로케일을 그대로 쓰면 한국어 head/canonical 아래에 영어 본문이 깔려 신호가 어긋난다.
 * 사용자가 언어를 직접 고른 적이 있을 때만 그 언어를 따르고, 아니면 경로의 언어를 쓴다.
 * 해당 로케일에 landing 번역이 없으면 아무것도 렌더링하지 않는다 (한국어 폴백 노출 방지).
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { copyLocaleFor, savedLocale } from '../i18n/index.js'

const props = defineProps({ /** 모바일 셸 도움말 안: 모바일 표현의 문구를 쓴다 */ mobile: { type: Boolean, default: false } })
const { t, te, locale } = useI18n()

// guideAll: 첫 화면(가장 자주 크롤링되는 페이지)에서 가이드 허브로. 새 가이드가 허브를 거쳐 빨리 발견되게 한다(2026-12-25, 색인 병목).
const KO_LINKS = [
  { key: 'landing.moreHowToUse', href: '/how-to-use.html' },
  { key: 'landing.moreFaq', href: '/faq.html' },
  { key: 'landing.guide1', href: '/guide/iphone-to-windows-photo-transfer.html' },
  { key: 'landing.guide2', href: '/guide/pc-bang-file-transfer.html' },
  { key: 'landing.guide3', href: '/guide/android-mac-airdrop-alternative.html' },
  { key: 'landing.guide4', href: '/guide/copy-text-phone-to-pc.html' },
  { key: 'landing.guideAll', href: '/guide/' }
]
const EN_LINKS = [
  { key: 'landing.guide1', href: '/en/guide/share-clipboard-between-phone-and-pc.html' },
  { key: 'landing.guide2', href: '/en/guide/airdrop-alternative-android-windows-mac.html' },
  { key: 'landing.guideAll', href: '/en/guide/' }
]
const JA_LINKS = [
  { key: 'landing.guide1', href: '/ja/guide/clipboard-share-pc-smartphone.html' },
  { key: 'landing.guide2', href: '/ja/guide/smartphone-pc-file-transfer-wifi.html' },
  { key: 'landing.guide3', href: '/ja/guide/iphone-windows-photo-transfer-wireless.html' },
  { key: 'landing.guideAll', href: '/ja/guide/' }
]
const RU_LINKS = [
  { key: 'landing.guide1', href: '/ru/guide/peredat-fajl-s-telefona-na-kompyuter-po-wi-fi.html' },
  { key: 'landing.guide2', href: '/ru/guide/foto-s-iphone-na-kompyuter-bez-provoda.html' },
  { key: 'landing.guide3', href: '/ru/guide/analog-snapdrop.html' },
  { key: 'landing.guideAll', href: '/ru/guide/' }
]
// es·pt·id 가이드는 2026-12-17~21에 생겼다(10,000 목표 레버 2). 언어 홈에서 이어 주지 않으면 크롤러가 늦게 찾는다.
const ES_LINKS = [
  { key: 'landing.guide1', href: '/es/guide/portapapeles-online.html' },
  { key: 'landing.guide2', href: '/es/guide/pasar-archivos-del-celular-a-la-pc-sin-cable.html' }
]
const PT_LINKS = [{ key: 'landing.guide1', href: '/pt/guide/area-de-transferencia-online.html' }]
const ID_LINKS = [{ key: 'landing.guide1', href: '/id/guide/kirim-file-dari-hp-ke-laptop.html' }]
// zh는 가이드 폴더가 없다. vi는 가이드가 있지만 /vi/ 설명 실험(intent 0064, 14일 판독 2027-01-03) 동안 홈을 건드리지 않는다.
// 링크가 없는 언어는 영어 가이드로 잘못 이어지지 않도록 숨긴다.
const LINKS = { ko: KO_LINKS, ja: JA_LINKS, ru: RU_LINKS, zh: [], vi: [], es: ES_LINKS, pt: PT_LINKS, it: [], id: ID_LINKS, de: [], fr: [], tr: [], hi: [], th: [] }

// 언어별 페이지와, 그 언어로 고정한 '이 언어로 보기' 문구 (보는 사람이 읽을 수 있어야 해서 i18n 키를 쓰지 않는다)
const LANG_PAGES = {
  ko: { href: '/', label: '이 페이지를 한국어로 보기' },
  en: { href: '/en/', label: 'Read this page in English' },
  ja: { href: '/ja/', label: 'このページを日本語で見る' },
  ru: { href: '/ru/', label: 'Открыть эту страницу на русском' },
  zh: { href: '/zh/', label: '查看此页面的中文版' },
  vi: { href: '/vi/', label: 'Xem trang này bằng tiếng Việt' },
  es: { href: '/es/', label: 'Ver esta página en español' },
  pt: { href: '/pt/', label: 'Ver esta página em português' },
  it: { href: '/it/', label: 'Vedi questa pagina in italiano' },
  id: { href: '/id/', label: 'Lihat halaman ini dalam bahasa Indonesia' },
  de: { href: '/de/', label: 'Diese Seite auf Deutsch ansehen' },
  fr: { href: '/fr/', label: 'Voir cette page en français' },
  tr: { href: '/tr/', label: 'Bu sayfayı Türkçe görüntüle' },
  hi: { href: '/hi/', label: 'यह पेज हिन्दी में देखें' },
  th: { href: '/th/', label: 'ดูหน้านี้เป็นภาษาไทย' }
}

// locale과 savedLocale 모두 반응형이라, 언어를 고르면 새로고침 없이 카피가 따라온다.
const copyLocale = computed(() =>
  copyLocaleFor({
    savedLocale: savedLocale.value,
    pathname: window.location.pathname,
    locale: locale.value
  })
)

/**
 * UI 언어와 카피 언어가 다를 때(예: 영어 브라우저로 한국어 페이지에 온 첫 방문자)
 * 원하는 언어의 페이지로 넘어갈 수 있는 탈출구. 언어 선택기를 못 찾는 사람을 위한 링크라
 * 보는 사람이 읽을 수 있어야 해서 i18n 키가 아니라 대상 언어로 고정한 문구를 쓴다.
 */
const altLink = computed(() => {
  if (locale.value === copyLocale.value) return null
  // 보는 사람의 언어 페이지가 있으면 그쪽, 없으면 영어 페이지(이미 영어면 한국어)
  if (LANG_PAGES[locale.value]) return LANG_PAGES[locale.value]
  return copyLocale.value === 'en' ? LANG_PAGES.ko : LANG_PAGES.en
})

/** copyLocale 기준으로 번역한다. te()로 먼저 막으므로 폴백(한국어)이 새지 않는다. */
// 모바일 셸의 도움말 안에서는 PC 전용 표현(Ctrl+V, '＋ 방')을 모바일 표현으로 바꾼 문구(landingMobile.*)를 쓴다
const tc = (key) => {
  if (props.mobile) {
    const mk = key.replace(/^landing\./, 'landingMobile.')
    if (mk !== key && te(mk, copyLocale.value)) return t(mk, {}, { locale: copyLocale.value })
  }
  return t(key, {}, { locale: copyLocale.value })
}

const available = computed(() => te('landing.headline', copyLocale.value))
const steps = ['landing.how1', 'landing.how2', 'landing.how3']
const useCases = ['landing.useCase1', 'landing.useCase2', 'landing.useCase3', 'landing.useCase4', 'landing.useCase5']
const safety = ['landing.safety1', 'landing.safety2', 'landing.safety3']
const faqs = [1, 2, 3, 4, 5].map((n) => ({ q: `landing.faq${n}q`, a: `landing.faq${n}a` }))
const links = computed(() =>
  (LINKS[copyLocale.value] ?? EN_LINKS).filter(
    (l) => te(l.key, copyLocale.value) && tc(l.key).trim().length > 0
  )
)
</script>

<template>
  <section
    v-if="available"
    data-testid="landing-content"
    aria-labelledby="landing-headline"
    class="mt-8 mb-4 flex flex-col gap-6 text-text-primary"
  >
    <a
      v-if="altLink"
      :href="altLink.href"
      data-testid="landing-alt-link"
      class="text-sm text-ink hover:underline"
    >{{ altLink.label }}</a>

    <div class="bg-surface border border-border rounded-none p-6">
      <h2 id="landing-headline" class="font-display font-bold text-xl leading-snug">{{ tc('landing.headline') }}</h2>
      <p class="mt-2 text-base leading-relaxed">{{ tc('landing.intro') }}</p>
    </div>

    <div class="bg-surface border border-border rounded-none p-6">
      <h2 class="font-display font-bold text-lg">{{ tc('landing.howTitle') }}</h2>
      <ol class="mt-2 flex flex-col gap-2 list-decimal pl-6 text-base leading-relaxed">
        <li v-for="key in steps" :key="key">{{ tc(key) }}</li>
      </ol>
    </div>

    <div class="bg-surface border border-border rounded-none p-6">
      <h2 class="font-display font-bold text-lg">{{ tc('landing.useCasesTitle') }}</h2>
      <ul class="mt-2 flex flex-col gap-2 list-disc pl-6 text-base leading-relaxed">
        <li v-for="key in useCases" :key="key">{{ tc(key) }}</li>
      </ul>
    </div>

    <div class="bg-surface border border-border rounded-none p-6">
      <h2 class="font-display font-bold text-lg">{{ tc('landing.safetyTitle') }}</h2>
      <ul class="mt-2 flex flex-col gap-2 list-disc pl-6 text-base leading-relaxed">
        <li v-for="key in safety" :key="key">{{ tc(key) }}</li>
      </ul>
    </div>

    <div class="bg-surface border border-border rounded-none p-6">
      <h2 class="font-display font-bold text-lg">{{ tc('landing.faqTitle') }}</h2>
      <div class="mt-2 flex flex-col gap-4">
        <div v-for="faq in faqs" :key="faq.q" data-testid="landing-faq-item">
          <h3 class="text-sm font-semibold">{{ tc(faq.q) }}</h3>
          <p class="mt-1 text-base leading-relaxed">{{ tc(faq.a) }}</p>
        </div>
      </div>
    </div>

    <nav v-if="links.length" aria-labelledby="landing-more-title" class="px-6">
      <h2 id="landing-more-title" class="font-display font-bold text-lg">{{ tc('landing.moreTitle') }}</h2>
      <ul class="mt-2 flex flex-col gap-2 text-base">
        <li v-for="link in links" :key="link.href">
          <a :href="link.href" data-testid="landing-link" class="text-ink hover:underline">{{ tc(link.key) }}</a>
        </li>
      </ul>
    </nav>
  </section>
</template>
