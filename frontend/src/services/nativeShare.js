import { isIOS } from '../utils/isIOS.js'
import { mimeOf, shareableMimeOf } from '../utils/fileMime.js'
import { readRoomFile } from './roomFile.js'
import { withScreenOn } from './wakeLock.js'
import { t } from '../i18n/translate.js'

/** 크로미움이 공유 시트로 넘기는 한도 */
export const SHARE_MAX_BYTES = 50 * 1024 * 1024

/** 파일 자체를 공유할 수 있는지. 안 되면(형식·크기·브라우저) 링크를 공유한다 */
export function canShareAsFile(name, size, nav = typeof navigator !== 'undefined' ? navigator : undefined) {
  if (!name || typeof nav?.share !== 'function' || typeof nav.canShare !== 'function') return false
  if (!(size <= SHARE_MAX_BYTES)) return false
  if (!shareableMimeOf(name) && !isIOS(nav)) return false
  try {
    return nav.canShare({ files: [new File(['x'], name, { type: mimeOf(name) })] })
  } catch {
    return false
  }
}

/**
 * 준비한 파일을 공유 시트로 연다. 브라우저는 누른 지 몇 초 안에만 시트를 열어 주므로,
 * 파일을 읽는 데 오래 걸렸으면 한 번 더 누를 버튼을 띄운다.
 * @returns {Promise<'shared'|'cancelled'|'waiting'>} 공유 시트가 거절하면 던진다
 */
export async function openShareSheet(files, { notification, message, label, onShared = () => {} }) {
  const askTap = () => {
    notification.showAction(message, label, async () => {
      try {
        await navigator.share({ files })
        onShared()
      } catch (err) {
        if (err?.name !== 'AbortError') notification.showError(t('notification.shareFailed'))
      }
    })
    return 'waiting'
  }
  if (navigator.userActivation && !navigator.userActivation.isActive) return askTap()
  try {
    notification.hideNotification()
    await navigator.share({ files })
    onShared()
    return 'shared'
  } catch (err) {
    if (err?.name === 'AbortError') return 'cancelled'
    if (err?.name === 'NotAllowedError') return askTap()
    throw err
  }
}

/** 방 파일 하나를 파일 그대로 공유한다 (받는 앱에 사라지는 링크가 아니라 사진·문서가 들어간다) */
export async function shareRoomFile(file, { lockState = null, notification, onShared }) {
  notification.clearAction()
  notification.showInfo(t('notification.sharePreparing'), 60000)
  try {
    const f = await withScreenOn(() => readRoomFile(file, { lockState, reason: 'share_file' }))
    return await openShareSheet([f], { notification, message: t('notification.shareReady'), label: t('file.share'), onShared })
  } catch (err) {
    console.error('[nativeShare] 공유 실패:', err?.code || err?.name || err)
    notification.showError(t('notification.shareFailed'))
    return 'failed'
  }
}
