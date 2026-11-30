/**
 * 보낸 기기 이름 ("졸린 판다 · Linux 터미널"). 이름 규칙은 웹과 같은 identityName, 낱말은 웹 번역 파일을 그대로 쓴다.
 */
import { identityName } from '../../frontend/src/utils/identityName.js'
import { identity as koId } from '../../frontend/src/i18n/locales/ko.json'
import { identity as enId } from '../../frontend/src/i18n/locales/en.json'

const TABLES = { ko: koId, en: enId }

/** `identity.adj[3]` 같은 키를 풀어 주는 아주 작은 번역 함수 */
function makeIdT(lang) {
  const id = TABLES[lang] || TABLES.en
  return (key, params = {}) => {
    const m = /^identity\.(adj|animal)\[(\d+)\]$/.exec(key)
    if (m) return id[m[1]][Number(m[2])] ?? ''
    if (key === 'identity.gender') return id.gender ?? ''
    if (key === 'identity.nameFormat') return String(id.nameFormat).replace(/\{(\w+)\}/g, (_, k) => params[k] ?? '')
    return key
  }
}

/** 서버가 붙인 sender({identity, deviceLabel, browser, model}) → 표시 이름 */
export function senderName(sender, lang = 'en') {
  if (!sender || typeof sender !== 'object') return ''
  const id = TABLES[lang] || TABLES.en
  const name = identityName(sender.identity, makeIdT(lang))
  const label = sender.deviceLabel
  const device = label === 'linux' && sender.model ? sender.model : (id.device?.[label] ?? id.device?.unknown ?? '')
  return [name, device].filter(Boolean).join(' · ')
}

/** 이 기기가 서버에 알리는 모델 이름 (웹 명단에 "Linux 터미널" 로 보인다) */
export function terminalModel(lang) {
  return lang === 'ko' ? 'Linux 터미널' : 'Linux terminal'
}
