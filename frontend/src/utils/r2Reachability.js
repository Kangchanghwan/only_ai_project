/**
 * "R2 직접 접속 불가" 세션 플래그.
 * 일부 학교 망이 SNI로 *.r2.cloudflarestorage.com을 막아 presigned PUT/GET이 네트워크 오류(ERR_SSL_PROTOCOL_ERROR)로 실패한다.
 * 한 번 감지하면 세션(탭) 동안 기억해 이후 업로드는 우리 도메인 프록시로, 다운로드는 공개 store 도메인으로 보낸다.
 */
const KEY = 'r2DirectBlocked'
let blocked = false

const storage = () => {
  try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null } catch { return null }
}

export function isR2DirectBlocked() {
  if (blocked) return true
  try {
    if (storage()?.getItem(KEY) === '1') { blocked = true }
  } catch { /* 저장소 접근 불가 → 메모리 플래그만 */ }
  return blocked
}

export function markR2DirectBlocked() {
  blocked = true
  try { storage()?.setItem(KEY, '1') } catch { /* ignore */ }
}

/** 테스트용 */
export function resetR2DirectBlocked() {
  blocked = false
  try { storage()?.removeItem(KEY) } catch { /* ignore */ }
}

/** 오프라인이 아닌데 XHR이 네트워크 오류로 끝났으면 R2 직접 접속 차단으로 본다 */
export const looksBlocked = () => typeof navigator === 'undefined' || navigator.onLine !== false

/** 프록시 파트 URL 판별 (`.../multipart/part?...`, 잠금은 `/locked/multipart/part`) */
export const PROXY_PART_PATH = '/multipart/part?'
export const isProxyPartUrl = (url) => typeof url === 'string' && url.includes(PROXY_PART_PATH)

let proxyHeaders = async () => ({})
/** 프록시 요청에 붙일 헤더(룸 토큰) 공급자를 등록한다 (r2Service가 등록) */
export function setProxyHeadersProvider(fn) { proxyHeaders = fn }
/** URL의 roomId로 헤더를 만든다 */
export async function headersForProxyUrl(url) {
  try {
    const roomId = new URL(url).searchParams.get('roomId')
    return roomId ? await proxyHeaders(roomId) : {}
  } catch { return {} }
}
