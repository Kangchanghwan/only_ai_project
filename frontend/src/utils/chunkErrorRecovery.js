/**
 * 배포 뒤 옛 탭 복구.
 * 지연 로드한 청크(설정·방 탭, 시트 등)의 옛 해시 파일이 새 배포에서 404가 되면 동적 import 가 실패해 탭이 빈 화면이 된다.
 * 한 번 새로고침해 새 빌드를 받는다. 무한 새로고침을 막으려고 시각을 sessionStorage 에 남기고,
 * 30초 안에 또 실패하면 안내만 한다. 업로드 중이면 새로고침을 미루고 안내만 한다.
 */
import { notificationService } from '../services/notificationService'
import { t } from '../i18n/translate'

export const RELOAD_KEY = 'chunk-reload-at'
export const RELOAD_GUARD_MS = 30000

const hasActiveUpload = () => {
  try {
    for (const u of notificationService.uploads.value.values()) if (u?.status === 'uploading') return true
  } catch { /* 상태를 못 읽으면 업로드 없음으로 본다 */ }
  return false
}

/**
 * @returns {'reload' | 'notify-upload' | 'notify-loop'} 한 일
 */
export function recoverFromChunkError({
  storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  now = Date.now,
  isUploading = hasActiveUpload,
  reload = () => window.location.reload(),
  notify = () => notificationService.showInfo(t('notification.appUpdated'), 8000)
} = {}) {
  if (isUploading()) { notify(); return 'notify-upload' }
  let last = 0
  try { last = Number(storage?.getItem(RELOAD_KEY)) || 0 } catch { last = 0 }
  if (last && now() - last < RELOAD_GUARD_MS) { notify(); return 'notify-loop' }
  try { storage?.setItem(RELOAD_KEY, String(now())) } catch { /* 저장 실패해도 한 번은 새로고침 */ }
  reload()
  return 'reload'
}

/** 앱 시작 때 한 번 설치한다 (Vite 가 동적 import 의존 청크 로드 실패 때 보내는 vite:preloadError) */
export function installChunkErrorRecovery(win = window, opts = {}) {
  const onError = (event) => {
    event.preventDefault()
    recoverFromChunkError(opts)
  }
  win.addEventListener('vite:preloadError', onError)
  return () => win.removeEventListener('vite:preloadError', onError)
}
