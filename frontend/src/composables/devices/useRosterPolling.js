import { watch, onBeforeUnmount } from 'vue'
import { useEventListener } from '@vueuse/core'
import { socketService } from '../../services/socketService'

export const ROSTER_POLL_MS = 15000

/**
 * 기기 목록이 보이는 창이 열려 있고 화면이 visible일 때만 15초마다 명단 스냅샷을 다시 받는다.
 * 닫히거나 hidden이면 바로 멈춘다. 응답 실패·RATE_LIMITED는 socketService가 조용히 무시한다.
 * @param {() => boolean} isOpen
 * @param {{ refresh?: () => void, intervalMs?: number }} [opts]
 */
export function useRosterPolling(isOpen, { refresh = () => socketService.refreshRosters(), intervalMs = ROSTER_POLL_MS } = {}) {
  let timer = null
  const stop = () => { if (timer) { clearInterval(timer); timer = null } }
  const sync = () => {
    const on = !!isOpen() && typeof document !== 'undefined' && document.visibilityState === 'visible'
    if (!on) { stop(); return }
    if (!timer) timer = setInterval(() => { if (document.visibilityState === 'visible') refresh() }, intervalMs)
  }
  watch(isOpen, sync, { immediate: true })
  useEventListener(typeof document !== 'undefined' ? document : null, 'visibilitychange', sync)
  onBeforeUnmount(stop)
  return { stop }
}
