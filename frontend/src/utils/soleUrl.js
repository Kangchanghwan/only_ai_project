const MAX_URL_LENGTH = 2048
// 공백·제어 문자, 그리고 주소를 다르게 보이게 만드는 문자(글자 방향 바꾸기, 폭 없는 문자)
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\s\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/

/**
 * 텍스트 전체가 웹 주소 하나일 때만 그 주소를 돌려준다. 아니면 null.
 * http·https만 받는다 (javascript:, intent: 등은 열지 않는다).
 * 역슬래시(`https://evil.com\@bank.com`)나 `https://bank.com@evil.com`처럼 아이디를 끼워 다른 사이트로 보이게 한 주소도 열지 않는다.
 */
export function soleUrl(text) {
  if (typeof text !== 'string') return null
  const s = text.trim()
  if (!s || s.length > MAX_URL_LENGTH || UNSAFE.test(s) || s.includes('\\') || !/^https?:\/\//i.test(s)) return null
  try {
    const u = new URL(s)
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname || u.username || u.password) return null
    // new URL('https://@evil.com') 은 username 이 비어 있다: 원문에서도 확인한다
    if (/^https?:\/\/[^/?#\\]*@/i.test(s)) return null
    return u.href
  } catch {
    return null
  }
}
