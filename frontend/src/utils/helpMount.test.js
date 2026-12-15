import { describe, it, expect, afterEach, vi } from 'vitest'
import { shouldMountHelpEagerly } from './helpMount'

describe('shouldMountHelpEagerly', () => {
  afterEach(() => { vi.unstubAllGlobals(); delete window.__PRERENDER__ })
  it('일반 브라우저는 지연', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' })
    expect(shouldMountHelpEagerly()).toBe(false)
  })
  it('검색 로봇·프리렌더는 바로 마운트', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 Mobile Safari/537.36 (compatible; Googlebot/2.1)' })
    expect(shouldMountHelpEagerly()).toBe(true)
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Safari' })
    window.__PRERENDER__ = true
    expect(shouldMountHelpEagerly()).toBe(true)
  })
})
