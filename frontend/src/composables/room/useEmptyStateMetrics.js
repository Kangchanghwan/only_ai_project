import { watch, onBeforeUnmount } from 'vue'
import { trackEvent } from '../../utils/analytics'
import { markAlone, onEmptyStateView, onIpConnected } from '../../utils/activationMetrics'
import { isMobileUa } from '../../utils/mobileUa'

// 기기 카드(ConnectionCard)를 지울 때(afbb6ff) 함께 사라진 측정을 같은 이름·같은 값으로 다시 보낸다.
// 세션 플래그 이름도 그대로 둔다 (activationMetrics의 alone_leave_* 판단이 cs_peer_joined를 읽는다).
export const VIEW_FLAG = 'cs_empty_state_view'
export const JOINED_FLAG = 'cs_peer_joined'
export const VIEW_DELAY_MS = 3000

function flagGet(k) { try { return sessionStorage.getItem(k) === '1' } catch { return false } }
function flagSet(k) { try { sessionStorage.setItem(k, '1') } catch { /* 무시 */ } }
function safeTrack(name, params) { try { trackEvent(name, params) } catch { /* 측정 실패는 화면에 영향 없음 */ } }

/**
 * 같은 네트워크 탭의 빈 화면 측정 (화면 변화 없음)
 *  - empty_state_view { is_mobile, locale }: 빈 화면 초대(QR)가 3초 이상 보였을 때, 세션당 1회. 이어서 qr_arrive_alone 판단
 *  - peer_joined { wait_sec, had_empty_state, is_mobile }: 혼자였다가 다른 기기가 처음 들어온 순간, 세션당 1회
 *  - 혼자가 된 첫 시각(markAlone)과 connected_any(way=ip_first|ip_existing)
 * @param {{ shown: () => boolean, alone: () => boolean, ipOthers: () => number, isIp: () => boolean, locale: () => string }} src
 */
export function useEmptyStateMetrics(src) {
  const isMobile = isMobileUa()
  let emptySince = null
  let viewTimer = null
  let viewSent = flagGet(VIEW_FLAG)
  let sawAlone = false
  const clearViewTimer = () => { if (viewTimer) { clearTimeout(viewTimer); viewTimer = null } }

  watch(() => !!src.alone(), (now) => {
    if (!now) return
    sawAlone = true
    if (emptySince === null) emptySince = Date.now()
    markAlone()
  }, { immediate: true })

  watch(() => !!src.shown(), (now) => {
    if (!now) { clearViewTimer(); return }
    if (viewSent || viewTimer) return
    viewTimer = setTimeout(() => {
      viewTimer = null
      if (viewSent || flagGet(VIEW_FLAG)) return
      viewSent = true
      flagSet(VIEW_FLAG)
      safeTrack('empty_state_view', { is_mobile: isMobile, locale: src.locale() })
      onEmptyStateView()
    }, VIEW_DELAY_MS)
  }, { immediate: true })

  // 같은 네트워크 탭에서 다른 기기가 0 → 1 이상이 된 첫 순간 (처음부터 있었으면 보내지 않는다)
  watch(() => src.ipOthers(), (n, prev) => {
    if (!src.isIp()) return
    if (prev === 0 && n >= 1 && sawAlone && emptySince !== null && !flagGet(JOINED_FLAG)) {
      flagSet(JOINED_FLAG)
      safeTrack('peer_joined', {
        wait_sec: Math.max(0, Math.round((Date.now() - emptySince) / 1000)),
        had_empty_state: viewSent,
        is_mobile: isMobile
      })
    }
  })

  // 같은 네트워크 탭에 다른 기기가 1대 이상 (처음부터 있었던 경우 포함): connected_any
  watch([() => src.ipOthers(), () => src.isIp()], ([n, ip]) => {
    if (ip && n >= 1) onIpConnected()
  }, { immediate: true })

  onBeforeUnmount(clearViewTimer)
}
