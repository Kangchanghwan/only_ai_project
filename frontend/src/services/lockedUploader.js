/**
 * 비밀번호 잠금 업로드 (브라우저용). 핵심은 lockedUploadCore.js 에 있고, 여기서는 기본 API·PUT 방식만 채운다.
 * 인자와 동작은 lockedUploadCore 와 같다. api·putPart 는 테스트에서 바꿀 수 있다.
 */
import { putPartXhr, uploadConcurrency } from './multipartUploader.js'
import { r2Service } from './r2Service.js'
import { lockedUploadCore } from './lockedUploadCore.js'

/** 잠그는 동안 파트(평문 64MiB + 암호문)가 메모리에 올라가므로 동시 업로드를 줄인다: 모바일 1, 그 외 2 */
export function lockedUploadConcurrency(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  return uploadConcurrency(userAgent) <= 2 ? 1 : 2
}

export function lockedUpload(roomId, file, lock, opts = {}) {
  return lockedUploadCore(roomId, file, lock, {
    ...opts,
    concurrency: Math.min(opts.concurrency ?? 2, lockedUploadConcurrency()) || 1,
    api: opts.api || r2Service.lockedMultipartApi,
    putPart: opts.putPart || putPartXhr
  })
}
