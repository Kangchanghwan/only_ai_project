import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useOverlayStore } from './overlay'

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('overlay store: 코드로 여러 개를 연달아 닫기', () => {
  let o
  beforeEach(() => { setActivePinia(createPinia()); o = useOverlayStore(); o.reset() })

  it('⋯ 시트 + 확인창을 같은 틱에 닫으면 뒤로 가기는 한 번(go(-2)), 남은 칸 수를 넘지 않는다', async () => {
    const go = vi.spyOn(history, 'go'); const back = vi.spyOn(history, 'back')
    const base = history.length
    o.push({ id: 'more' }); o.push({ id: 'confirm' })
    expect(history.length).toBe(base + 2)
    o.remove('confirm'); o.remove('more'); o.remove('more') // 중복 close 는 무시
    await tick()
    expect(back).not.toHaveBeenCalled()
    expect(go).toHaveBeenCalledTimes(1)
    expect(go).toHaveBeenCalledWith(-2)
    expect(o.stack.length).toBe(0)
    go.mockRestore(); back.mockRestore()
  })

  it('뒤로 가기로 ⋯ 시트가 이미 닫힌 뒤 확인창만 코드로 닫으면 1칸만 치운다', async () => {
    const go = vi.spyOn(history, 'go'); const back = vi.spyOn(history, 'back')
    o.push({ id: 'a' }); o.push({ id: 'b' })
    window.dispatchEvent(new PopStateEvent('popstate')) // b 가 뒤로 가기로 닫힘
    o.remove('b') // 이미 없음
    o.remove('a')
    await tick()
    expect(back).toHaveBeenCalledTimes(1)
    expect(go).not.toHaveBeenCalled()
    go.mockRestore(); back.mockRestore()
  })

  it('남은 칸이 없으면 history 를 건드리지 않는다', async () => {
    const go = vi.spyOn(history, 'go')
    o.push({ id: 'a' })
    window.dispatchEvent(new PopStateEvent('popstate'))
    o.remove('a')
    await tick()
    expect(go).not.toHaveBeenCalled()
    go.mockRestore()
  })
})
