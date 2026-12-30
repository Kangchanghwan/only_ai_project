/**
 * 화면을 채우려고 앱이 스스로 하는 잠긴 파일 조회(이름 풀기·salt 확인)를 한 줄로 세운다.
 * 파일이 수백 개인 방에서 한꺼번에 나가면 서버의 IP별 제한에 걸려 업로드·받기까지 막히기 때문이다.
 * 사용자가 누른 받기·삭제·수정은 이 줄을 쓰지 않는다 (기다리게 하지 않는다).
 *
 * - 동시에 PASSIVE_CONCURRENCY개까지. 429를 받으면 줄 전체가 쉬었다가 하나씩 천천히 보낸다.
 * - 화면에서 사라진 카드의 작업은 보내지 않고 버린다.
 */
export const PASSIVE_CONCURRENCY = 4
export const PASSIVE_RETRY_DELAYS = [2000, 4000, 8000, 15000, 30000]
/** 429 뒤 이 시간 동안은 하나씩, 간격을 두고 보낸다 (서버 회복 속도 초당 4건의 절반 이하만 써서 업로드 몫을 남긴다) */
export const PASSIVE_SLOW_MS = 60_000
export const PASSIVE_SLOW_GAP_MS = 1000

/** 서버의 IP별 요청 제한인지. 비밀번호 시도 초과(LOCKED_OUT)도 429지만 다시 보내면 안 된다 */
const isRateLimited = (err) => err?.status === 429 && err?.code !== 'LOCKED_OUT'

export function createPassiveQueue({ now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const waiting = []
  let running = 0
  let resumeAt = 0
  let slowUntil = 0
  let timer = false

  function pump() {
    if (timer) return
    while (waiting.length) {
      const t = now()
      if (running >= (t < slowUntil ? 1 : PASSIVE_CONCURRENCY)) return
      if (t < resumeAt) {
        timer = true
        sleep(resumeAt - t).then(() => { timer = false; pump() })
        return
      }
      start(waiting.shift())
    }
  }

  async function start(job) {
    if (!job.isAlive()) { job.resolve(undefined); return }
    running++
    if (now() < slowUntil) resumeAt = now() + PASSIVE_SLOW_GAP_MS
    try {
      job.resolve(await job.task())
    } catch (err) {
      if (isRateLimited(err) && job.attempt < PASSIVE_RETRY_DELAYS.length) {
        const t = now()
        resumeAt = Math.max(resumeAt, t + PASSIVE_RETRY_DELAYS[job.attempt++])
        slowUntil = resumeAt + PASSIVE_SLOW_MS
        waiting.unshift(job)
      } else {
        job.reject(err)
      }
    } finally {
      running--
      pump()
    }
  }

  /**
   * @param {() => Promise<T>} task
   * @param {() => boolean} [isAlive] false면 보내지 않고 undefined로 끝낸다
   * @returns {Promise<T|undefined>}
   * @template T
   */
  return function run(task, isAlive = () => true) {
    return new Promise((resolve, reject) => {
      waiting.push({ task, isAlive, resolve, reject, attempt: 0 })
      pump()
    })
  }
}

export const runPassive = createPassiveQueue()
