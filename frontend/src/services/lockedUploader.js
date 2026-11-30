/**
 * 비밀번호 잠금 업로드 (브라우저용). 핵심은 lockedUploadCore.js 에 있고, 여기서는 기본 API·PUT 방식만 채운다.
 * 인자와 동작은 lockedUploadCore 와 같다. api·putPart 는 테스트에서 바꿀 수 있다.
 */
import { putPartXhr } from './multipartUploader.js'
import { r2Service } from './r2Service.js'
import { lockedUploadCore } from './lockedUploadCore.js'

export function lockedUpload(roomId, file, lock, opts = {}) {
  return lockedUploadCore(roomId, file, lock, {
    ...opts,
    api: opts.api || r2Service.lockedMultipartApi,
    putPart: opts.putPart || putPartXhr
  })
}
