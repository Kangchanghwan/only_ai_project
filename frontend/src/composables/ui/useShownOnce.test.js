import { describe, it, expect } from 'vitest'
import { ref, nextTick } from 'vue'
import { useShownOnce } from './useShownOnce'

describe('useShownOnce', () => {
  it('처음엔 false, 한 번 참이 되면 다시 거짓이 되어도 true 유지', async () => {
    const open = ref(null)
    const shown = useShownOnce(() => open.value)
    expect(shown.value).toBe(false)
    open.value = { a: 1 }
    expect(shown.value).toBe(true)
    open.value = null
    await nextTick()
    expect(shown.value).toBe(true)
  })
  it('처음부터 참이면 바로 true', () => {
    expect(useShownOnce(() => true).value).toBe(true)
  })
})
