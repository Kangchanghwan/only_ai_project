import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { fixKoJosa } from '../utils/koJosa.js'
import ko from './locales/ko.json'
import en from './locales/en.json'

// 지원하는 언어 목록
export const languages = [
  { code: 'ko', name: '한국어', nativeName: 'Korean' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'zh', name: '中文', nativeName: 'Chinese' },
  { code: 'es', name: 'Español', nativeName: 'Spanish' },
  { code: 'fr', name: 'Français', nativeName: 'French' },
  { code: 'pt', name: 'Português', nativeName: 'Portuguese' },
  { code: 'ar', name: 'العربية', nativeName: 'Arabic' },
  { code: 'ru', name: 'Русский', nativeName: 'Russian' },
  { code: 'id', name: 'Bahasa Indonesia', nativeName: 'Indonesian' },
  { code: 'de', name: 'Deutsch', nativeName: 'German' },
  { code: 'ja', name: '日本語', nativeName: 'Japanese' },
  { code: 'fa', name: 'فارسی', nativeName: 'Persian' },
  { code: 'tr', name: 'Türkçe', nativeName: 'Turkish' },
  { code: 'pl', name: 'Polski', nativeName: 'Polish' },
  { code: 'nl', name: 'Nederlands', nativeName: 'Dutch' },
  { code: 'cs', name: 'Čeština', nativeName: 'Czech' },
  { code: 'vi', name: 'Tiếng Việt', nativeName: 'Vietnamese' },
  { code: 'uk', name: 'Українська', nativeName: 'Ukrainian' },
  { code: 'sv', name: 'Svenska', nativeName: 'Swedish' },
  { code: 'hu', name: 'Magyar', nativeName: 'Hungarian' },
  { code: 'ro', name: 'Română', nativeName: 'Romanian' },
  { code: 'it', name: 'Italiano', nativeName: 'Italian' },
  { code: 'hi', name: 'हिन्दी', nativeName: 'Hindi' },
  { code: 'th', name: 'ไทย', nativeName: 'Thai' }
]

const SUPPORTED = new Set(languages.map((lang) => lang.code))

/** 언어별 정적 경로가 있는 로케일. `/en`, `/ja/...`, `/zh/`처럼 경로가 시작하면 그 언어 */
export const PATH_LOCALES = ['en', 'ja', 'ru', 'zh', 'vi', 'es', 'pt', 'it', 'id', 'de', 'fr', 'tr', 'hi', 'th']

const PATH_RE = new RegExp(`^/(${PATH_LOCALES.join('|')})(/|$)`)

/** `/en`, `/ja/`, `/ru/guide/...` 같은 경로면 그 언어 코드, 아니면 null */
export function pathLocale(pathname) {
  const m = PATH_RE.exec(pathname || '')
  return m ? m[1] : null
}

/** 저장된 로케일 > URL 경로 > 브라우저 언어(ko*는 ko, 미지원 언어는 en) */
export function resolveLocale({ savedLocale, pathname, browserLanguage }) {
  if (savedLocale && SUPPORTED.has(savedLocale)) return savedLocale
  const fromPath = pathLocale(pathname)
  if (fromPath) return fromPath
  const code = (browserLanguage || '').split('-')[0].toLowerCase()
  if (!code) return 'ko'
  return SUPPORTED.has(code) ? code : 'en'
}

/**
 * `/`(한국어 랜딩)에 들어온 비한국어 브라우저에게 안내할 언어 페이지.
 * 안내 대상이 아니면 null (경로 언어가 있거나, 저장된 언어가 있거나, 브라우저가 한국어).
 * 자동 이동은 하지 않는다(SEO). { locale, path } 반환.
 */
export function localeNoticeTarget({ savedLocale, pathname, browserLanguage }) {
  if (savedLocale || pathLocale(pathname)) return null
  const code = (browserLanguage || '').split('-')[0].toLowerCase()
  if (!code || code === 'ko') return null
  const locale = PATH_LOCALES.includes(code) ? code : 'en'
  return { locale, path: `/${locale}/` }
}

/** 저장소 접근이 막힌 환경(사파리 사생활 보호 모드 등)에서 부팅이 깨지지 않도록 감싼다. 접근이 막히면 null */
export function readSavedLocale() {
  try {
    return localStorage.getItem('user-locale')
  } catch {
    return null
  }
}

/**
 * 사용자가 직접 고른 언어(localStorage 'user-locale')를 반응형으로 보관한다.
 * localStorage 자체는 반응형이 아니라서, 이 ref 없이는 언어를 골라도
 * (이미 같은 locale이면 locale.value가 바뀌지 않으므로) 카피와 head가 새로고침 전까지 갱신되지 않는다.
 */
export const savedLocale = ref(readSavedLocale())

/** 사용자가 고른 언어를 저장하고 반응형 상태에 반영한다 */
export function setSavedLocale(code) {
  try {
    localStorage.setItem('user-locale', code)
  } catch {
    // 저장소 접근이 막힌 환경에서도 화면 상태는 갱신한다
  }
  savedLocale.value = code
}

/**
 * 검색엔진용 카피(랜딩 섹션, SEO 메타, FAQ JSON-LD)에 쓸 로케일.
 * 사용자가 직접 고른 언어가 있으면 그 언어, 없으면 페이지 경로의 언어를 쓴다.
 * Googlebot은 navigator.language=en-US + 빈 localStorage로 렌더링하므로,
 * 이 규칙이 없으면 한국어 페이지(/)에 영어 카피가 섞여 canonical/hreflang 신호와 어긋난다.
 */
export function copyLocaleFor({ savedLocale, pathname, locale }) {
  return savedLocale ? locale : (pathLocale(pathname) || 'ko')
}

const defaultLocale = resolveLocale({
  savedLocale: readSavedLocale(),
  pathname: window.location.pathname,
  browserLanguage: navigator.language || navigator.userLanguage
})

// en(fallback)과 ko만 정적으로 싣고, 나머지는 필요할 때 불러온다
const EAGER = new Set(['en', 'ko'])
const loading = new Map()

/** 로케일 메시지가 로드되어 있도록 보장한다 (이미 있으면 즉시 반환) */
export function loadLocale(code) {
  if (!SUPPORTED.has(code) || EAGER.has(code)) return Promise.resolve()
  if (i18n.global.availableLocales.includes(code)) return Promise.resolve()
  if (!loading.has(code)) {
    loading.set(code, import(`./locales/${code}.json`)
      .then((mod) => { i18n.global.setLocaleMessage(code, mod.default || mod) })
      .catch((err) => { loading.delete(code); throw err }))
  }
  return loading.get(code)
}

/** 메시지를 먼저 불러온 뒤 locale을 바꾼다. 로드에 실패하면 영어 fallback으로 전환한다 */
export async function setLocale(code) {
  try {
    await loadLocale(code)
  } catch (err) {
    console.warn('[i18n] locale load failed:', code, err)
  }
  i18n.global.locale.value = code
}

/** 초기 로케일 메시지가 준비되면 resolve. 앱 마운트 전에 await */
export function i18nReady() {
  return loadLocale(defaultLocale).catch((err) => {
    console.warn('[i18n] initial locale load failed:', defaultLocale, err)
  })
}

const i18n = createI18n({
  legacy: false,
  // 비동기 로케일은 로드가 끝난 뒤 i18nReady()에서 적용한다. 그 전엔 en/ko만 쓴다
  locale: EAGER.has(defaultLocale) ? defaultLocale : 'en',
  // 번역이 빠진 키는 한국어 대신 영어로 대체한다 (비한국어 UI에 한국어가 섞이지 않도록)
  fallbackLocale: 'en',
  // 한국어 문구의 "와(과)", "이(가)" 같은 조사를 앞 글자 받침에 맞게 하나로 고른다 (ko일 때만)
  postTranslation: (str) => (i18n.global.locale.value === 'ko' ? fixKoJosa(str) : str),
  messages: { ko, en }
})

if (!EAGER.has(defaultLocale)) {
  // 모듈 평가 시점에 시작해 두고, main.js가 i18nReady()를 await한 뒤 locale을 적용한다
  i18nReady().then(() => { i18n.global.locale.value = defaultLocale })
}

export default i18n
