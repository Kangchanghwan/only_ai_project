import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { useRosterPolling } from './useRosterPolling'

const setVis = (s) => { Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }
afterEach(() => { vi.useRealTimers(); setVis('visible') })

describe('useRosterPolling', () => {
  it('열림+visible일 때만 15초마다, 닫힘/hidden이면 즉시 중지', async () => {
    vi.useFakeTimers()
    const open = ref(false)
    const refresh = vi.fn()
    const w = mount(defineComponent({ setup() { useRosterPolling(() => open.value, { refresh }); return () => null } }))
    vi.advanceTimersByTime(30000)
    expect(refresh).not.toHaveBeenCalled()
    open.value = true; await w.vm.$nextTick()
    vi.advanceTimersByTime(15000); expect(refresh).toHaveBeenCalledTimes(1)
    setVis('hidden'); vi.advanceTimersByTime(45000); expect(refresh).toHaveBeenCalledTimes(1)
    setVis('visible'); vi.advanceTimersByTime(15000); expect(refresh).toHaveBeenCalledTimes(2)
    open.value = false; await w.vm.$nextTick()
    vi.advanceTimersByTime(45000); expect(refresh).toHaveBeenCalledTimes(2)
    w.unmount()
  })
})
