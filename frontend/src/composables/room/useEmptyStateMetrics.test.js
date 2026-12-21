import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, enableAutoUnmount } from '@vue/test-utils'
import { defineComponent, h, ref, nextTick } from 'vue'

const track = vi.hoisted(() => vi.fn())
const am = vi.hoisted(() => ({ markAlone: vi.fn(), onEmptyStateView: vi.fn(), onIpConnected: vi.fn() }))
vi.mock('../../utils/analytics', () => ({ trackEvent: track }))
vi.mock('../../utils/activationMetrics', () => am)

import { useEmptyStateMetrics } from './useEmptyStateMetrics'

// 같은 네트워크 탭 상태를 흉내 낸다: shown = 빈 화면 초대가 보임, others = 나 말고 같은 네트워크 기기 수
const shown = ref(false)
const others = ref(0)
const scope = ref('ip')
const tick = ref(0) // 다시 그리기만 일으키는 값
const Host = defineComponent({
  setup() {
    useEmptyStateMetrics({
      shown: () => shown.value,
      alone: () => scope.value === 'ip' && others.value === 0,
      ipOthers: () => others.value,
      isIp: () => scope.value === 'ip',
      locale: () => 'ko'
    })
    return () => h('div', String(tick.value))
  }
})
enableAutoUnmount(afterEach) // 앞 시험의 감시가 다음 시험 값을 보지 않게
const names = () => track.mock.calls.map((c) => c[0])
const count = (n) => names().filter((x) => x === n).length

beforeEach(() => {
  vi.useFakeTimers()
  track.mockReset(); Object.values(am).forEach((f) => f.mockReset())
  sessionStorage.clear()
  shown.value = false; others.value = 0; scope.value = 'ip'; tick.value = 0
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh)')
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('useEmptyStateMetrics: empty_state_view', () => {
  it('빈 화면이 3초 이상 보이면 예전과 같은 값으로 1회, 이어서 qr_arrive_alone 판단', async () => {
    shown.value = true
    mount(Host)
    vi.advanceTimersByTime(2000)
    expect(names()).not.toContain('empty_state_view')
    vi.advanceTimersByTime(1500)
    expect(track).toHaveBeenCalledWith('empty_state_view', { is_mobile: false, locale: 'ko' })
    expect(am.onEmptyStateView).toHaveBeenCalledTimes(1)
    expect(am.markAlone).toHaveBeenCalled()
  })

  it('다시 그려도, 숨었다 다시 보여도, 다시 마운트해도 세션당 1회', async () => {
    shown.value = true
    const w = mount(Host)
    vi.advanceTimersByTime(3500)
    tick.value++; await nextTick()
    shown.value = false; await nextTick()
    shown.value = true; await nextTick()
    vi.advanceTimersByTime(5000)
    w.unmount()
    mount(Host)
    vi.advanceTimersByTime(5000)
    expect(count('empty_state_view')).toBe(1)
  })

  it('다른 기기가 있어 빈 화면이 안 보이면 보내지 않는다 (connected_any는 ip_existing 쪽)', async () => {
    others.value = 1
    mount(Host)
    vi.advanceTimersByTime(10_000)
    expect(names()).not.toContain('empty_state_view')
    expect(names()).not.toContain('peer_joined')
    expect(am.markAlone).not.toHaveBeenCalled()
    expect(am.onIpConnected).toHaveBeenCalled()
  })

  it('3초 전에 상대가 들어오면 view 없음, peer_joined는 had_empty_state=false', async () => {
    shown.value = true
    mount(Host)
    vi.advanceTimersByTime(1000)
    others.value = 1; shown.value = false; await nextTick()
    vi.advanceTimersByTime(5000)
    expect(names()).not.toContain('empty_state_view')
    expect(track).toHaveBeenCalledWith('peer_joined', { wait_sec: 1, had_empty_state: false, is_mobile: false })
  })

  it('view 뒤에 상대가 들어오면 peer_joined(wait_sec, had_empty_state=true) 세션당 1회 + connected_any', async () => {
    shown.value = true
    mount(Host)
    vi.advanceTimersByTime(10_000)
    others.value = 1; shown.value = false; await nextTick()
    expect(track).toHaveBeenCalledWith('peer_joined', { wait_sec: 10, had_empty_state: true, is_mobile: false })
    expect(am.onIpConnected).toHaveBeenCalled()
    others.value = 0; await nextTick()
    others.value = 1; await nextTick()
    expect(count('peer_joined')).toBe(1)
  })

  it('휴대폰이면 is_mobile=true', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile')
    shown.value = true
    mount(Host)
    vi.advanceTimersByTime(3500)
    expect(track).toHaveBeenCalledWith('empty_state_view', { is_mobile: true, locale: 'ko' })
  })

  it('trackEvent가 던져도 멈추지 않는다', async () => {
    track.mockImplementation(() => { throw new Error('x') })
    shown.value = true
    const w = mount(Host)
    vi.advanceTimersByTime(4000)
    others.value = 1; await nextTick()
    expect(w.text()).toBe('0')
  })
})
