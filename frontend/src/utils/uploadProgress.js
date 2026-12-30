import { reportError } from './userErrors.js'
import { t } from '../i18n/translate.js'
import { FRIENDLY_ERROR_CODES } from './apiErrors.js'
import { trackEvent } from './analytics.js'
import { isNetworkFailure } from './uploadRetry.js'

/** 완료 항목을 목록에 남겨 두는 시간(ms) */
const COMPLETED_UPLOAD_REMOVE_DELAY_MS = 1500
/** 취소 토스트/GA4 이벤트를 한 번에 묶는 시간(ms). "모두 취소" 시 개수를 합치기 위함 */
export const CANCEL_BATCH_DELAY_MS = 150

// 진행 중/대기 중 업로드의 취소 함수 (uploadId -> () => boolean). 업로드 호출이 여러 개여도 공유된다.
const cancelers = new Map()

// 실패 카드의 다시 시도 함수 (uploadId -> () => Promise)
const retriers = new Map()
/** 같은 파일을 다시 올려도 결과가 같은 실패 */
const NOT_RETRYABLE_CODES = new Set(['FILE_EMPTY', 'FILE_TOO_LARGE', 'ROOM_SIZE_EXCEEDED', 'FILE_SIZE_EXCEEDED'])

/** 실패 카드의 '다시 시도'. 전송이 시작되면 옛 카드는 사라진다 */
export async function retryUpload(uploadId) {
  const retry = retriers.get(uploadId)
  if (retry) await retry()
}

/** 실패 카드 '닫기': 들고 있던 파일을 놓는다 */
export function forgetUpload(uploadId) {
  retriers.delete(uploadId)
}

/** 업로드 카드 하나를 취소한다. 취소 요청이 접수되면 true */
export function cancelUpload(uploadId) {
  const cancel = cancelers.get(uploadId)
  return cancel ? cancel() : false
}

/** 취소 가능한 모든 업로드를 취소한다. 접수된 개수를 반환 */
export function cancelAllUploads() {
  let count = 0
  for (const cancel of [...cancelers.values()]) {
    if (cancel()) count++
  }
  return count
}

/**
 * 업로드 진행 카드(알림 패널)와 업로드 콜백을 연결한다.
 *
 * - 실제 전송이 시작된(onStart) 파일만 진행 항목을 가진다.
 *   크기 초과/빈 파일처럼 검증에서 거절된 파일, presign 실패 등 전송 시작 전에 실패한 파일은
 *   항목을 만들지 않고 에러 토스트만 띄운다 (항목이 "진행 중"으로 남는 문제 방지).
 * - 실패한 항목은 닫기 전까지 남는다. 다시 해 볼 만한 실패는 '다시 시도'를 갖는다.
 */
export function createUploadProgress(notification) {
  const ids = new Map() // file -> uploadId
  const percents = new Map() // file -> 마지막 진행률
  let cancelBatch = []
  let cancelTimer = null

  function flushCancels() {
    cancelTimer = null
    const batch = cancelBatch
    cancelBatch = []
    if (batch.length === 0) return
    for (const c of batch) {
      trackEvent('upload_cancelled', {
        size_mb: Math.round(c.size / 1024 / 1024),
        progress_pct: c.percent,
        method: c.method,
        count: batch.length
      })
    }
    notification.showInfo(batch.length > 1
      ? t('notification.uploadsCancelled', { count: batch.length })
      : t('notification.uploadCancelled'))
  }

  function ensureCard(file, cancel) {
    let uploadId = ids.get(file)
    if (!uploadId) {
      uploadId = crypto.randomUUID()
      ids.set(file, uploadId)
      notification.addUpload(uploadId, file.name, { cancellable: !!cancel })
    }
    if (cancel) cancelers.set(uploadId, cancel)
    return uploadId
  }

  function remove(uploadId, delay) {
    setTimeout(() => notification.removeUpload(uploadId), delay)
  }

  /** 이미 할 일을 알려 주는 서버 오류(한도·크기 등)는 그대로, 나머지는 원인 대신 "다시 올려 주세요" */
  function errorMessage(file, error) {
    if (error?.code === 'FILE_EMPTY' || FRIENDLY_ERROR_CODES.has(error?.code)) return error.message
    const name = file?.name ?? ''
    // 앞선 파일들이 네트워크 문제로 연달아 실패해 보내지 않은 파일: 원인은 이미 기록했다
    if (error?.code === 'NOT_CONNECTED') return t('errors.notSentYet')
    if (error?.code === 'UPLOAD_HALTED') return t('errors.uploadNetwork', { name })
    reportError('upload', error)
    return t(isNetworkFailure(error) ? 'errors.uploadNetwork' : 'errors.uploadUser', { name })
  }

  return {
    /** 대기열에 들어간 파일: 카드를 만들고 취소 핸들을 연결한다 */
    queue(file, handle) {
      ensureCard(file, () => handle.cancel())
    },
    start(file) {
      ensureCard(file)
    },
    /** extra: 잠금 업로드면 { locked: true, encPercent } (잠그는 중/올리는 중 2단 표시) */
    progress(file, percent, extra) {
      percents.set(file, percent)
      const uploadId = ids.get(file)
      if (uploadId) {
        if (extra) notification.updateUpload(uploadId, percent, extra)
        else notification.updateUpload(uploadId, percent)
      }
    },
    /** 취소 확정: 카드를 즉시 제거하고 토스트/GA4는 묶어서 한 번만 보낸다 (실패 토스트 없음) */
    cancelled(file, info = {}) {
      const uploadId = ids.get(file)
      if (uploadId) {
        cancelers.delete(uploadId)
        notification.removeUpload(uploadId)
        ids.delete(file)
      }
      cancelBatch.push({ size: info.size ?? file.size ?? 0, method: info.method, percent: percents.get(file) ?? 0 })
      percents.delete(file)
      if (!cancelTimer) cancelTimer = setTimeout(flushCancels, CANCEL_BATCH_DELAY_MS)
    },
    /** 카드만 조용히 치운다 (폴더 공유에서 이번에 보내지 않은 파일: 폴더 쪽이 나중에 다시 보낸다) */
    discard(file) {
      const uploadId = ids.get(file)
      if (!uploadId) return
      cancelers.delete(uploadId)
      percents.delete(file)
      ids.delete(file)
      notification.removeUpload(uploadId)
    },
    complete(file) {
      const uploadId = ids.get(file)
      if (!uploadId) return
      cancelers.delete(uploadId)
      percents.delete(file)
      notification.completeUpload(uploadId)
      remove(uploadId, COMPLETED_UPLOAD_REMOVE_DELAY_MS)
      ids.delete(file)
    },
    fail(file, error, retry) {
      const retryable = !!retry && !NOT_RETRYABLE_CODES.has(error?.code)
      // 전송 시작 전 실패(주소 발급 실패 등)도 다시 시도할 수 있게 카드를 만든다
      if (retryable) ensureCard(file)
      const uploadId = ids.get(file)
      if (uploadId) {
        cancelers.delete(uploadId)
        percents.delete(file)
      }
      // 원인을 콘솔에 남긴다 (토스트 문구는 사용자용이라 이유가 없다)
      console.error('[upload] 실패:', file?.name, error?.code || error?.name, error?.message)
      const message = errorMessage(file, error)
      if (uploadId) {
        notification.failUpload(uploadId, message, { retryable })
        if (retryable) {
          let busy = false
          retriers.set(uploadId, async () => {
            if (busy) return
            busy = true
            try {
              await retry(() => { retriers.delete(uploadId); notification.removeUpload(uploadId) })
            } finally {
              busy = false
            }
          })
        }
        ids.delete(file)
      }
      notification.showError(message)
    }
  }
}
