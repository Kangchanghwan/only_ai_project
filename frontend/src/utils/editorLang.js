// 사이트 언어 -> 임베드 편집기(office/hwp)에 넘길 ?lang= 값.
// office 편집기가 화면 언어 팩을 가진 코드만 넘기고, 없는 언어는 'en' 으로 보낸다
// (생략하면 편집기가 브라우저 언어로 정해서, 사이트 화면 언어와 달라질 수 있다).
export const OFFICE_LANGS = [
  'ar', 'az', 'be', 'bg', 'ca', 'cs', 'da', 'de', 'el', 'en', 'es', 'eu', 'fi', 'fr', 'gl', 'he', 'hr', 'hu', 'hy', 'id',
  'it', 'ja', 'ko', 'lo', 'lv', 'ms', 'nl', 'no', 'pl', 'pt', 'pt-pt', 'ro', 'ru', 'si', 'sk', 'sl', 'sq', 'sr-cyrl',
  'sr', 'sv', 'tr', 'uk', 'ur', 'vi', 'zh', 'zh-tw',
]

function norm(locale) {
  return String(locale ?? '').trim().toLowerCase().replace(/_/g, '-')
}

export function officeLangOf(locale) {
  const v = norm(locale)
  const primary = v.split('-')[0]
  let code = primary
  if (primary === 'zh') code = /^zh-(tw|hk|mo|hant)(-|$)/.test(v) ? 'zh-tw' : 'zh'
  else if (v === 'pt-pt') code = 'pt-pt'
  else if (v === 'sr-cyrl' || v.startsWith('sr-cyrl-')) code = 'sr-cyrl'
  return OFFICE_LANGS.includes(code) ? code : 'en'
}

// hwp, media 편집기는 ko / en 만 있다.
export function koEnLangOf(locale) {
  return norm(locale).startsWith('ko') ? 'ko' : 'en'
}

// kind: 'hwp' | 'office' | 'media'
export function editorLangOf(kind, locale) {
  return kind === 'office' ? officeLangOf(locale) : koEnLangOf(locale)
}
