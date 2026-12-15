/** 휴대폰·태블릿 UA 인지 (가벼운 판별만: p2pProbe 같은 무거운 모듈을 시작 번들에 끌어오지 않으려고 분리) */
export function isMobileUa(ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return /iPhone|iPad|iPod|Android|Mobi/i.test(ua || '')
}
