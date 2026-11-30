/**
 * 잠긴 파일을 받으면서 푸는 순수 부분 (브라우저 전역 없음). 브라우저 쪽은 lockedDownloader.js 가 다시 내보내고, 터미널(cli)도 이것을 쓴다.
 */
import { importRawKey, createDecryptor } from '../utils/lockCrypto.js'

const lockError = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra })

/**
 * 받으면서 풀어 평문 조각을 write 로 바로 넘긴다 (전체를 메모리에 모으지 않는다. 크기 제한 없음).
 * write(Uint8Array) 가 던지면 중단하고 그대로 던진다. 인증 실패·잘림은 finish 에서 던진다.
 */
export async function decryptToWriter({ url, size, ctSize, dkRaw, np, write, onProgress, fetchImpl = fetch }) {
  const dk = await importRawKey(dkRaw)
  const response = await fetchImpl(url)
  if (!response.ok || !response.body) throw lockError('LOCK_DOWNLOAD_FAILED', { status: response.status })
  const reader = response.body.getReader()
  const decryptor = createDecryptor(dk, np, size)
  let loaded = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      loaded += value.length
      for (const plain of await decryptor.push(value)) await write(plain)
      onProgress?.(ctSize ? Math.min(100, Math.floor((loaded / ctSize) * 100)) : 0)
    }
    decryptor.finish()
  } catch (e) {
    try { await reader.cancel?.() } catch { /* ignore */ }
    throw e
  }
}
