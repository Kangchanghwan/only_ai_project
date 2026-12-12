import { trackEvent } from './analytics'

/**
 * 초대 링크 공유 (모바일). 사용자 제스처 안에서 바로 불러야 한다.
 * navigator.share가 있으면 시스템 공유창, 취소(AbortError)는 조용히 끝, 없거나 실패하면 클립보드 복사 + 토스트.
 * @param {{ url: string, text: string, scope: string, t: Function, notify?: {showSuccess: Function, showError: Function},
 *   nav?: Navigator, track?: Function }} o
 * @returns {Promise<'share'|'cancel'|'copy'|'fail'>}
 */
export async function shareInvite({ url, text, scope, t, notify = null, nav = typeof navigator !== 'undefined' ? navigator : null, track = trackEvent }) {
  if (!url) return 'fail'
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'Clipboard Share', text, url })
      track('invite_share', { method: 'share', scope })
      return 'share'
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancel'
      // 그 밖의 실패는 복사로 넘어간다
    }
  }
  try {
    await nav.clipboard.writeText(url)
    track('invite_share', { method: 'copy', scope })
    notify?.showSuccess?.(t('invite.linkCopied'))
    return 'copy'
  } catch {
    notify?.showError?.(t('group.failed'))
    return 'fail'
  }
}
