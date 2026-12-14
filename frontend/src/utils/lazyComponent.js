import { defineAsyncComponent } from 'vue'
import { recoverFromChunkError } from './chunkErrorRecovery'

/** defineAsyncComponent + 청크 로드 실패(배포로 사라진 옛 해시 파일) 복구: 같은 정책으로 새로고침/안내 */
export function lazyComponent(loader) {
  return defineAsyncComponent({
    loader,
    onError(error, _retry, fail) {
      recoverFromChunkError()
      fail(error)
    }
  })
}
