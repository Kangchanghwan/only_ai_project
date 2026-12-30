/**
 * @file identity.js
 * @description 기기 정체성(형용사+동물) 표시/저장/힌트 수집 유틸.
 *              서버는 인덱스 {adj, animal, suffix?}만 주고받고, 이름은 보는 사람의 언어로 여기서 만든다.
 *              인덱스 순서는 backend/src/utils/identity.ts, i18n의 identity.adj / identity.animal 과 같아야 한다.
 */

import { ADJ_COUNT, ANIMAL_COUNT, isValidIdentity, sameIdentity, identityName } from './identityName.js'

export { ADJ_COUNT, ANIMAL_COUNT, isValidIdentity, sameIdentity, identityName }

/** 동물 인덱스 → 파일명(assets/animals/{id}.svg), 이모지(토스트용), 아바타 배경색 */
export const ANIMALS = [
  { id: 'panda', emoji: '🐼', bg: '#E8EEF4' },
  { id: 'fox', emoji: '🦊', bg: '#FFE7D1' },
  { id: 'cat', emoji: '🐱', bg: '#FFF1C7' },
  { id: 'dog', emoji: '🐶', bg: '#F3E3D3' },
  { id: 'rabbit', emoji: '🐰', bg: '#FADCE7' },
  { id: 'bear', emoji: '🐻', bg: '#EAD9C8' },
  { id: 'koala', emoji: '🐨', bg: '#DDE6EE' },
  { id: 'tiger', emoji: '🐯', bg: '#FFE3B8' },
  { id: 'lion', emoji: '🦁', bg: '#FFEDB5' },
  { id: 'penguin', emoji: '🐧', bg: '#D6E8F7' },
  { id: 'owl', emoji: '🦉', bg: '#E7DDF3' },
  { id: 'frog', emoji: '🐸', bg: '#D9F0D3' },
  { id: 'monkey', emoji: '🐵', bg: '#F1DFC8' },
  { id: 'hamster', emoji: '🐹', bg: '#FFE9CF' },
  { id: 'otter', emoji: '🦦', bg: '#D8EDEA' },
  { id: 'hedgehog', emoji: '🦔', bg: '#EBDDD0' },
  { id: 'turtle', emoji: '🐢', bg: '#D5EFDC' },
  { id: 'dolphin', emoji: '🐬', bg: '#D3EAFB' },
  { id: 'whale', emoji: '🐳', bg: '#CFE3F8' },
  { id: 'octopus', emoji: '🐙', bg: '#F9D8E3' },
  { id: 'chick', emoji: '🐥', bg: '#FFF4B8' },
  { id: 'unicorn', emoji: '🦄', bg: '#EFDDF8' },
  { id: 'raccoon', emoji: '🦝', bg: '#E3E3E8' },
  { id: 'sloth', emoji: '🦥', bg: '#E6DCCB' }
]

// 인라인(base64)하지 않고 해시된 별도 파일로 내보낸다 (JS 번들 비대화 방지, 화면에 쓰이는 것만 로드)
const svgUrls = import.meta.glob('../assets/animals/*.svg', { eager: true, query: '?no-inline', import: 'default' })

/** 동물 인덱스의 SVG URL (범위 밖이면 null) */
export function animalSrc(animal) {
  const meta = ANIMALS[animal]
  if (!meta) return null
  return svgUrls[`../assets/animals/${meta.id}.svg`] ?? null
}

export function animalEmoji(animal) {
  return ANIMALS[animal]?.emoji ?? '🐾'
}

export function animalBg(animal) {
  return ANIMALS[animal]?.bg ?? '#E5E7EB'
}

/** 한글 문자열 끝 글자의 받침 여부 (한글이 아니면 null) */
function koBatchim(text) {
  const code = (text || '').trim().slice(-1).charCodeAt(0)
  if (!(code >= 0xac00 && code <= 0xd7a3)) return null
  return (code - 0xac00) % 28
}

/** 조사 '으로/로': 받침이 없거나 ㄹ이면 '로' */
export function koEuro(word) {
  const b = koBatchim(word)
  return b === null || b === 0 || b === 8 ? '로' : '으로'
}

/** 조사 '이/가' */
export function koGa(word) {
  const b = koBatchim(word)
  return b === null || b === 0 ? '가' : '이'
}

const BROWSER_KEYS = {
  Chrome: 'Chrome', Safari: 'Safari', Edge: 'Edge', Firefox: 'Firefox', Opera: 'Opera', Whale: 'Whale',
  'Samsung Internet': 'Samsung', KakaoTalk: 'KakaoTalk', Naver: 'Naver', Instagram: 'Instagram', Facebook: 'Facebook'
}

/** 서버가 준 브라우저 이름의 현지화된 표기 */
function browserName(browser, t) {
  return t(`identity.browser.${BROWSER_KEYS[browser] || 'Unknown'}`)
}

const DEVICE_KEYS = new Set(['mac', 'windows_pc', 'iphone', 'ipad', 'android_phone', 'android_tablet', 'galaxy', 'linux', 'chromebook', 'unknown'])

/** 기기 종류 표기. 안드로이드 폰은 기종명을 알면 기종명을 쓴다 (예: "Pixel 8") */
export function deviceName(source, t) {
  const label = DEVICE_KEYS.has(source?.deviceLabel) ? source.deviceLabel : 'unknown'
  // 안드로이드 폰, 그리고 터미널 앱(clipshare)이 힌트로 보낸 이름("Linux 터미널")은 그대로 보여 준다
  if ((label === 'android_phone' || label === 'linux') && source.model) return source.model
  return t(`identity.device.${label}`)
}

/** "Mac 크롬" 처럼 기기+브라우저 */
export function deviceAndBrowser(source, t) {
  // 터미널 앱(clipshare)은 브라우저가 아니므로 "Linux 터미널"만 보여 준다
  if (source?.deviceLabel === 'linux' && source.model) return deviceName(source, t)
  return `${deviceName(source, t)} ${browserName(source.browser, t)}`
}

/**
 * "Android 크롬으로 접속한 용감한 여우" / "Brave Fox on Android Chrome"
 * source는 room-users의 device 또는 서버가 붙인 sender
 */
export function describeConnected(source, t) {
  const name = identityName(source.identity, t)
  const device = deviceName(source, t)
  const browser = browserName(source.browser, t)
  return t('identity.connectedAs', { name, device, browser, josa: koEuro(browser) })
}

/** 새 기기 토스트: "🦊 Android 크롬으로 접속한 용감한 여우가 들어왔어요" */
export function describeJoined(source, t) {
  const name = identityName(source.identity, t)
  const desc = describeConnected(source, t)
  return `${animalEmoji(source.identity.animal)} ${t('identity.toastJoined', { desc, ga: koGa(name) })}`
}

/** 접속 시점 등 상대 시간 ("3분 전"). Intl이 로케일별 문구를 만든다 */
export function formatRelativeTime(timestamp, locale, now = Date.now()) {
  const diffSec = Math.round((timestamp - now) / 1000)
  const abs = Math.abs(diffSec)
  let rtf
  try {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  } catch {
    rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  }
  if (abs < 45) return rtf.format(0, 'second')
  if (abs < 45 * 60) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 22 * 3600) return rtf.format(Math.round(diffSec / 3600), 'hour')
  return rtf.format(Math.round(diffSec / 86400), 'day')
}

/** 좁은 딱지용 짧은 상대 시간 ("5m", "4h", "5 Min."). 방금은 초 단위 */
function formatCompactRelativeTime(timestamp, locale, now = Date.now()) {
  const diffSec = Math.round((now - timestamp) / 1000)
  const abs = Math.abs(diffSec)
  let unit, value
  if (abs < 45) { unit = 'second'; value = Math.max(abs, 0) }
  else if (abs < 45 * 60) { unit = 'minute'; value = Math.round(abs / 60) }
  else if (abs < 22 * 3600) { unit = 'hour'; value = Math.round(abs / 3600) }
  else { unit = 'day'; value = Math.round(abs / 86400) }
  const opts = { style: 'unit', unit, unitDisplay: 'narrow' }
  try {
    return new Intl.NumberFormat(locale, opts).format(value)
  } catch {
    return new Intl.NumberFormat('en', opts).format(value)
  }
}

/** 딱지용: 6자 이하면 보통 형식, 넘으면 짧은 형식 */
export function formatBadgeTime(timestamp, locale, now = Date.now()) {
  const full = formatRelativeTime(timestamp, locale, now)
  return Array.from(full).length <= 6 ? full : formatCompactRelativeTime(timestamp, locale, now)
}

// 저장된 정체성·기기 ID·접속 힌트는 접속에 바로 필요한 것만 모은 가벼운 모듈에 있다 (services/earlySocket.js 가 먼저 쓴다)
export { saveIdentity, loadIdentity, getDeviceId, collectClientHints } from './deviceAuth.js'
