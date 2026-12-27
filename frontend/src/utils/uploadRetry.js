/**
 * 업로드 재시도 규칙 (한곳에서 정한다).
 *
 * 재시도가 겹겹이 쌓여 요청이 폭증하지 않도록 다음을 지킨다.
 * - 재시도는 한 층에서만 한다. 폴더 공유는 폴더 쪽이 다시 보내므로 여기서는 작은 파일을 다시 보내지 않는다.
 * - 횟수 상한이 있고, 대기 시간은 늘어나며 조금씩 흩뜨린다(여러 기기가 같은 순간에 몰리지 않게).
 * - 다시 해도 같은 결과인 오류(404 등)는 바로 멈춘다.
 * - 파일이 연달아 네트워크 문제로 실패하면 남은 파일은 시작하지 않는다(createUploadBreaker).
 */

/** 작은 파일(100MB 이하): 처음 1번 + 재시도 2번 */
export const SMALL_RETRY_DELAYS = [2000, 6000]
/** 큰 파일의 파트: 재시도 4번 */
export const PART_RETRY_DELAYS = [1000, 2000, 4000, 8000]
/** 폴더 공유의 큰 파일 파트: 재시도 1번 (작은 파일은 0번) */
export const FOLDER_PART_RETRY_DELAYS = [2000]
/** 이만큼 연달아 최종 실패하면 남은 파일을 시작하지 않는다 */
export const BREAKER_LIMIT = 3
/** 다시 온라인이 된 뒤 이만큼은 기다렸다 보낸다 (연결이 끊겼다 붙었다 할 때 연속 전송 방지) */
const ONLINE_SETTLE_MS = 1000

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const cancelError = () => Object.assign(new Error('Upload canceled'), { code: 'UPLOAD_CANCELED' })

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** 0.75~1.25배로 흩뜨린다 */
export const jitter = (ms, random = Math.random) => Math.round(ms * (0.75 + random() * 0.5))

/** 서버 응답 없이 끊긴 오류인지 (XHR 네트워크 오류·시간 초과, fetch 실패) */
export function isNetworkFailure(err) {
  if (!err || err.status) return false
  if (err.network === true || err.code === 'NETWORK' || err.code === 'TIMEOUT') return true
  return err instanceof TypeError && /fetch|network|load failed/i.test(String(err.message || ''))
}

const isTransientStatus = (status) => status === 408 || status === 429 || (status >= 500 && status <= 599)

/** 저장소가 잠깐 받지 못한 오류인지. 우리 서버의 안내 코드(하루 한도 등)가 붙은 오류는 아니다 */
export function isTransientUploadError(err) {
  return isNetworkFailure(err) || (!err?.code && isTransientStatus(err?.status))
}

/** 같은 주소로 한 번 더 보내 볼 만한 오류인지. 시간 초과(5분)는 다시 보내지 않는다 */
const isRetryable = (err) => err?.code !== 'TIMEOUT' && isTransientUploadError(err)

/** ms만큼 쉰다. signal이 취소되면 바로 깨어난다 */
export function pause(ms, { signal, sleep = defaultSleep } = {}) {
  if (!signal) return sleep(ms)
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const wake = () => { signal.removeEventListener('abort', wake); resolve() }
    signal.addEventListener('abort', wake, { once: true })
    Promise.resolve(sleep(ms)).then(wake, reject)
  })
}

/**
 * 오프라인이면 다시 연결될 때까지 기다리고, 연결되면 잠깐 더 기다린다. 온라인이면 바로 끝난다.
 * signal이 취소되면 바로 깨어난다 (취소 확인은 호출한 쪽이 한다).
 */
export async function waitUntilOnline({ signal, sleep, random } = {}) {
  while (isOffline() && !signal?.aborted) {
    await new Promise((resolve) => {
      const done = () => {
        window.removeEventListener('online', done)
        signal?.removeEventListener('abort', done)
        resolve()
      }
      window.addEventListener('online', done)
      signal?.addEventListener('abort', done, { once: true })
    })
    if (!signal?.aborted) await pause(ONLINE_SETTLE_MS + (random || Math.random)() * 500, { signal, sleep })
  }
}

/**
 * 한 덩어리로 보내는 업로드를 정해진 횟수까지만 다시 보낸다.
 * @param {() => Promise<T>} send 한 번 보내기
 * @param {object} [opts]
 * @param {number[]} [opts.delays] 재시도 대기 시간. 길이가 곧 재시도 횟수
 * @param {AbortSignal} [opts.signal]
 * @param {() => boolean} [opts.shouldStop] true면 남은 재시도를 하지 않는다
 * @param {() => void} [opts.onRetry]
 * @template T
 * @returns {Promise<T>}
 */
export async function sendWithRetry(send, { delays = SMALL_RETRY_DELAYS, signal, shouldStop, onRetry, sleep, random } = {}) {
  for (let attempt = 0; ; attempt++) {
    await waitUntilOnline({ signal, sleep, random })
    if (signal?.aborted) throw cancelError()
    try {
      return await send()
    } catch (err) {
      if (signal?.aborted || attempt >= delays.length || !isRetryable(err) || shouldStop?.()) throw err
      onRetry?.()
      await pause(jitter(delays[attempt], random), { signal, sleep })
    }
  }
}

/**
 * 연달아 실패하면 나머지를 멈추는 차단기.
 * 네트워크·저장소 장애만 센다. 하나라도 성공하면 다시 0부터 센다.
 */
export function createUploadBreaker(limit = BREAKER_LIMIT) {
  let streak = 0
  let open = false
  return {
    isOpen: () => open,
    success() { streak = 0 },
    failure(err) {
      if (!isTransientUploadError(err)) return
      streak++
      if (streak >= limit) open = true
    },
    /** 시작하지 않은 파일에 붙일 오류 */
    haltError: () => Object.assign(new Error('Upload halted: network'), { code: 'UPLOAD_HALTED' })
  }
}
