import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8')
const gaScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('G-GT656L9026'))
const gaTags = () => [...document.head.querySelectorAll('script[src*="googletagmanager"]')]

afterEach(() => { document.head.querySelectorAll('script[src*="googletagmanager"]').forEach((e) => e.remove()); delete window.__csGaLoaded; delete window.requestIdleCallback; delete window.dataLayer; delete window.gtag; localStorage.clear() })

describe('index.html: gtag/js 는 load 이후로 미룬다', () => {
  it('스크립트가 있고 fontshare preconnect 는 그대로다', () => {
    expect(gaScript).toBeTruthy()
    expect(html).toMatch(/rel="preconnect"[^>]*fontshare|fontshare[^>]*rel="preconnect"/)
  })
  it('dataLayer·config 는 즉시 쌓고, gtag/js 삽입은 한가할 때(최대 3초) 한 번만 한다', () => {
    vi.stubGlobal('location', { hostname: 'www.clipboardapp.org', search: '', href: 'https://www.clipboardapp.org/?utm_source=x' })
    const rIC = vi.fn()
    window.requestIdleCallback = rIC
    Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true })
    try {
      // eslint-disable-next-line no-new-func
      new Function(gaScript)()
      expect(window.dataLayer.map((a) => a[0])).toEqual(['consent', 'set', 'js', 'config'])
      expect(window.dataLayer[0][2]).toMatchObject({ ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
      expect(window.dataLayer[3][2]).toEqual({ allow_google_signals: false, allow_ad_personalization_signals: false, page_location: 'https://www.clipboardapp.org/?utm_source=x' })
      expect(gaTags()).toHaveLength(0)
      expect(rIC).toHaveBeenCalledWith(expect.any(Function), { timeout: 3000 })
      rIC.mock.calls[0][0](); rIC.mock.calls[0][0]()
      expect(gaTags()).toHaveLength(1)
    } finally { delete document.readyState; vi.unstubAllGlobals() }
  })
  it('주소의 # 뒤(다운로드 링크의 방 ID·파일 이름)는 GA에 넘기지 않는다', () => {
    vi.stubGlobal('location', { hostname: 'www.clipboardapp.org', search: '?utm_source=x', href: 'https://www.clipboardapp.org/?utm_source=x#/download?r=room-1a2b3c4d5e6f&f=WyLruYTrsIAucGRmIl0' })
    window.requestIdleCallback = vi.fn()
    new Function(gaScript)()
    vi.unstubAllGlobals()
    expect(window.dataLayer[3][2]).toEqual({ allow_google_signals: false, allow_ad_personalization_signals: false, page_location: 'https://www.clipboardapp.org/?utm_source=x' })
  })
  it('내부 트래픽 표시가 있으면 로드하지 않는다', () => {
    vi.stubGlobal('location', { hostname: 'www.clipboardapp.org', search: '', href: 'https://www.clipboardapp.org/' })
    localStorage.setItem('cs_internal', '1')
    const rIC = vi.fn(); window.requestIdleCallback = rIC
    new Function(gaScript)()
    vi.unstubAllGlobals()
    expect(rIC).not.toHaveBeenCalled()
    expect(gaTags()).toHaveLength(0)
  })
})
