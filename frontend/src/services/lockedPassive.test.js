import { describe, it, expect, vi } from 'vitest'
import { createPassiveQueue, PASSIVE_CONCURRENCY, PASSIVE_RETRY_DELAYS } from './lockedPassive.js'

const limited = () => Object.assign(new Error('429'), { status: 429, code: 'RATE_LIMITED' })
/** 시간이 sleep으로만 흐르는 가짜 시계 */
const clock = () => { let t = 0; return { now: () => t, sleep: async (ms) => { t += ms } } }

describe('lockedPassive', () => {
  it('동시에 정해진 수까지만 보낸다', async () => {
    const run = createPassiveQueue()
    let now = 0; let max = 0
    await Promise.all(Array.from({ length: 20 }, () => run(async () => { max = Math.max(max, ++now); await new Promise((r) => setTimeout(r, 1)); now-- })))
    expect(max).toBe(PASSIVE_CONCURRENCY)
  })

  it('서버 제한(연속 240, 초당 4)과 같은 조건에서 300건 × 2요청이 모두 끝나고 거절은 몇 건뿐이다', async () => {
    const c = clock()
    let tokens = 240; let last = 0; let rejected = 0
    const server = () => {
      tokens = Math.min(240, tokens + ((c.now() - last) / 1000) * 4); last = c.now()
      if (tokens < 1) { rejected++; throw limited() }
      tokens--
    }
    const run = createPassiveQueue(c)
    const done = await Promise.all(Array.from({ length: 300 }, (_, i) => run(async () => { server(); await null; server(); return i })))
    expect(done).toHaveLength(300)
    expect(rejected).toBeLessThan(20)
  })

  it('계속 429면 정해진 횟수까지만 하고 포기한다', async () => {
    const run = createPassiveQueue(clock())
    const task = vi.fn(async () => { throw limited() })
    await expect(run(task)).rejects.toMatchObject({ status: 429 })
    expect(task).toHaveBeenCalledTimes(PASSIVE_RETRY_DELAYS.length + 1)
  })

  it.each([{ status: 429, code: 'LOCKED_OUT' }, { status: 403, code: 'WRONG_PASSWORD' }, { status: 404 }])('%o 는 다시 보내지 않고, 다음 작업은 이어 간다', async (e) => {
    const run = createPassiveQueue(clock())
    const task = vi.fn(async () => { throw Object.assign(new Error('x'), e) })
    await expect(run(task)).rejects.toMatchObject(e)
    expect(task).toHaveBeenCalledTimes(1)
    expect(await run(async () => 'ok')).toBe('ok')
  })

  it('화면에서 사라진 카드의 작업은 보내지 않는다', async () => {
    const task = vi.fn()
    expect(await createPassiveQueue()(task, () => false)).toBeUndefined()
    expect(task).not.toHaveBeenCalled()
  })
})
