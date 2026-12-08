/**
 * "R2 직접 접속 불가" 세션 플래그.
 * 일부 학교 망이 SNI로 *.r2.cloudflarestorage.com을 막아 presigned PUT/GET이 네트워크 오류(ERR_SSL_PROTOCOL_ERROR)로 실패한다.
 * 한 번 감지하면 세션(탭) 동안 기억해 이후 업로드는 우리 도메인 프록시로, 다운로드는 공개 store 도메인으로 보낸다.
 */
const KEY = 'r2DirectBlocked'
let blocked = false
/** 직접 접속 확인 결과 (Promise<boolean>, 탭당 1회) */
let probe = null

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
  probe = null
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

const R2_HOST_RE = /\.r2\.cloudflarestorage\.com$/i
/** presigned R2 직접 주소인지 (store 커스텀 도메인·Blob·테스트 주소는 아님) */
export function isR2DirectUrl(url) {
  try { return R2_HOST_RE.test(new URL(url).hostname) } catch { return false }
}

/**
 * presigned URL로 이동(<a> 클릭·새 탭)하기 전에 R2에 직접 닿는지 확인한다.
 * 이동은 연결 실패를 코드에서 잡을 수 없어, 막힌 망에서는 탭이 R2 주소의 브라우저 오류 화면
 * (ERR_SSL_PROTOCOL_ERROR)으로 넘어간다. 그래서 이동 전에 같은 주소로 1바이트만 요청해 본다.
 * - no-cors + Range 0-0, 응답 헤더가 오면 바로 abort해 본문은 받지 않는다.
 * - 네트워크 오류(온라인인데 TypeError)면 차단으로 표시하고 false. 이후 이 탭은 store 도메인 경로를 쓴다.
 * - 시간 초과·오프라인은 차단으로 보지 않고 true (느린 망 오판 방지), 결과는 기억하지 않는다.
 * - 닿으면 탭 동안 기억해 다음 다운로드부터는 확인하지 않는다.
 *
 * @param {string} url
 * @param {{fetchImpl?: Function, timeoutMs?: number}} [opts]
 * @returns {Promise<boolean>} 직접 이동해도 되면 true
 */
export async function ensureR2DirectReachable(url, { fetchImpl = (...a) => fetch(...a), timeoutMs = 5000 } = {}) {
  if (isR2DirectBlocked()) return false
  if (!isR2DirectUrl(url)) return true
  if (!probe) {
    probe = (async () => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
      let timedOut = false
      const timer = setTimeout(() => { timedOut = true; ctrl?.abort() }, timeoutMs)
      try {
        await fetchImpl(url, { mode: 'no-cors', cache: 'no-store', headers: { Range: 'bytes=0-0' }, signal: ctrl?.signal })
        try { ctrl?.abort() } catch { /* 본문 취소 */ }
        return 'ok'
      } catch {
        if (timedOut || !looksBlocked()) return 'unknown'
        markR2DirectBlocked()
        return 'blocked'
      } finally {
        clearTimeout(timer)
      }
    })()
  }
  const current = probe
  const result = await current
  if (result === 'unknown' && probe === current) probe = null
  return result !== 'blocked'
}
