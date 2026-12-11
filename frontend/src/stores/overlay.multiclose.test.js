import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useOverlayStore } from './overlay'

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

// 실제 브라우저처럼 back/go 가 비동기로 popstate 를 내는 가짜 history. idx 0 = 앱 첫 화면(이전 페이지는 -1)
let idx, len, calls
function fakeHistory() {
  idx = 0; len = 1; calls = { push: 0, back: 0, go: 0 }
  const traverse = (d) => setTimeout(() => {
    idx += d
    if (idx < 0) { idx = -1; return } // 앱 이탈
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, 5)
  vi.spyOn(history, 'pushState').mockImplementation(() => { calls.push++; idx++; len = idx + 1 })
  vi.spyOn(history, 'back').mockImplementation(() => { calls.back++; traverse(-1) })
  vi.spyOn(history, 'go').mockImplementation((n) => { calls.go++; traverse(n) })
}

describe('overlay store: 같은 틱 열기·닫기 정산', () => {
  let o
  beforeEach(() => { vi.restoreAllMocks(); setActivePinia(createPinia()); o = useOverlayStore(); o.reset(); fakeHistory() })
  afterEach(() => vi.restoreAllMocks())

  it('⋯ 시트 닫힘 + 확인창 열림이 같은 틱 → history 무변화(칸 재사용), 확인 버튼으로 닫으면 칸 0, 앱 유지', async () => {
    o.push({ id: 'more' }); await tick()
    expect(idx).toBe(1)
    const pushBefore = calls.push
    o.remove('more'); o.push({ id: 'confirm' }) // 같은 틱
    await tick(20)
    expect(calls.push).toBe(pushBefore) // 새 칸을 쌓지 않는다
    expect(calls.back + calls.go).toBe(0)
    expect(idx).toBe(1)
    o.remove('confirm') // "모두 삭제" 확인
    await tick(20)
    expect(idx).toBe(0) // 칸 0, 이전 페이지(-1)로 나가지 않음
    expect(o.stack).toHaveLength(0)
  })

  it('닫기 후 다음 틱에 열기 → 정산이 끝난 뒤 새 칸을 쌓는다 (back 이 새 칸을 지우지 않음)', async () => {
    o.push({ id: 'a' }); await tick()
    o.remove('a')
    await Promise.resolve() // 다음 틱: back 은 이미 예약되어 비행 중
    o.push({ id: 'b' })
    await tick(30)
    expect(idx).toBe(1)
    expect(o.stack.map((x) => x.id)).toEqual(['b'])
    o.remove('b'); await tick(30)
    expect(idx).toBe(0)
  })

  it('⋯ 시트 + 확인창을 같은 틱에 모두 닫으면 go(-2) 한 번, 앱 유지', async () => {
    o.push({ id: 'more' }); await tick(); o.push({ id: 'confirm' }); await tick()
    expect(idx).toBe(2)
    o.remove('confirm'); o.remove('more'); o.remove('more')
    await tick(20)
    expect(calls.go).toBe(1); expect(idx).toBe(0)
  })

  it('뒤로 가기로 이미 닫힌 오버레이 몫은 치우지 않는다', async () => {
    o.push({ id: 'a' }); await tick(); o.push({ id: 'b' }); await tick()
    history.back(); await tick(20) // 사용자 뒤로 가기: b 닫힘
    expect(o.stack.map((x) => x.id)).toEqual(['a'])
    o.remove('a'); await tick(20)
    expect(idx).toBe(0)
  })
})
