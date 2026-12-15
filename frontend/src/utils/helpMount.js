/**
 * 모바일 사용법 창을 처음부터 마운트할지.
 * 사용자는 처음 열 때 불러오면 되지만, 검색 로봇(렌더링한 DOM을 색인)에게는 소개·FAQ가 DOM에 있어야 한다.
 * 프리렌더 중에도 마운트한다.
 */
const BOT_UA = /bot|crawl|spider|slurp|yeti|daum|naver|bingpreview|lighthouse|headlesschrome|prerender/i

export function shouldMountHelpEagerly() {
  if (typeof window !== 'undefined' && window.__PRERENDER__) return true
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
  return BOT_UA.test(ua)
}
