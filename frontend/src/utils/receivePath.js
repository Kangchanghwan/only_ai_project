/**
 * 받기 폴더가 쓰는 경로 규칙 (순수 함수). 브라우저 받기 폴더와 터미널(cli) 받기가 같은 규칙을 쓴다.
 */

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g

/** 경로 한 칸을 안전하게: / \ 와 제어문자를 지우고, 비었거나 . .. 이면 _ */
export function sanitizeSegment(name) {
  const s = String(name ?? '').replace(CONTROL, '').replace(/[/\\]/g, '').trim()
  if (!s || s === '.' || s === '..' || /^\.+$/.test(s)) return '_'
  return s
}

/** 이름 충돌 시 '이름 (n).확장자' */
export function numberedName(name, n) {
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return `${name} (${n})`
  return `${name.slice(0, dot)} (${n})${name.slice(dot)}`
}

