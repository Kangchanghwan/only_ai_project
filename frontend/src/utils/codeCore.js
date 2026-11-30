/**
 * 그림 코드의 순수 부분(그림 자산·번역 없이): 검증, 무작위 생성, 서버 경로(route), SPAKE2 입력, 숫자 표기.
 * 터미널 클라이언트(CLI)도 쓰므로 vite 전용 기능(import.meta.glob, JSON import)을 넣지 않는다.
 * pictureCode.js 가 이것을 다시 내보낸다.
 */
export const CODE_ALPHABET = 24
export const CODE_LENGTH = 4

/** 그림 인덱스 4개 검증 */
export const isValidCode = (code) =>
  Array.isArray(code) && code.length === CODE_LENGTH && code.every((n) => Number.isInteger(n) && n >= 0 && n < CODE_ALPHABET)

/** 균일한 무작위 인덱스 하나 (거절 샘플링으로 편향 없음) */
function randomIndex() {
  const limit = 256 - (256 % CODE_ALPHABET)
  const buf = new Uint8Array(1)
  for (;;) {
    globalThis.crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % CODE_ALPHABET
  }
}

/** 무작위 그림 코드 4개 */
export const randomCode = () => Array.from({ length: CODE_LENGTH }, randomIndex)

/** 서버에 알리는 앞 2개 */
export function routeOf(code) {
  if (!isValidCode(code)) throw new Error('CODE_INVALID')
  return [code[0], code[1]]
}

/** SPAKE2 비밀번호 입력용 4바이트 */
export function codeBytes(code) {
  if (!isValidCode(code)) throw new Error('CODE_INVALID')
  return Uint8Array.from(code)
}

/**
 * 같은 코드를 숫자로 적는 표기 (리눅스 터미널에서 손으로 칠 때). 그림 하나 = 두 자리(00~23), 4개를 이어 8자리, 보여 줄 때는 "1704-2311".
 * 그림 코드와 경로·비밀번호가 완전히 같다(표기만 다르다): 서버·SPAKE2는 달라진 게 없다.
 */
export function codeToDigits(code) {
  if (!isValidCode(code)) throw new Error('CODE_INVALID')
  const s = code.map((n) => String(n).padStart(2, '0')).join('')
  return `${s.slice(0, 4)}-${s.slice(4)}`
}

/** 숫자 표기 → 그림 인덱스 4개. 공백·하이픈은 무시하고, 8자리가 아니거나 23을 넘는 쌍이 있으면 null */
export function digitsToCode(text) {
  if (typeof text !== 'string') return null
  const s = text.replace(/[\s-]/g, '')
  if (!/^\d{8}$/.test(s)) return null
  const code = [0, 2, 4, 6].map((i) => Number(s.slice(i, i + 2)))
  return isValidCode(code) ? code : null
}
