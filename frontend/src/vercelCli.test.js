// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const front = load('../vercel.json')
const root = load('../../vercel.json')

describe('/c 는 install.sh 를 내려준다 (curl -fsSL clipboardapp.org/c | sh -s <코드>)', () => {
  it('frontend/vercel.json: /c 와 /c/ 가 /cli/install.sh 로 가고, 다른 규칙(페이지 .html 리다이렉트)보다 앞에 있다', () => {
    const idx = (src) => front.redirects.findIndex((r) => r.source === src)
    for (const src of ['/c', '/c/']) {
      const i = idx(src)
      expect(i, src).toBeGreaterThanOrEqual(0)
      expect(front.redirects[i].destination).toBe('/cli/install.sh')
      expect(front.redirects[i].permanent).toBe(false)
    }
    const apex = front.redirects.findIndex((r) => r.has?.some((h) => h.type === 'host'))
    expect(idx('/c')).toBeLessThan(apex)
    expect(idx('/c/')).toBeLessThan(apex)
  })

  it('apex → www 는 308(permanent)이라 curl -L 이 따라간다', () => {
    const apex = front.redirects.find((r) => r.has?.some((h) => h.type === 'host'))
    expect(apex.permanent).toBe(true)
    expect(apex.destination).toBe('https://www.clipboardapp.org/$1')
  })

  it('루트 vercel.json: /c 는 install.sh 로 다시 쓰고 SPA rewrite 에서 제외한다', () => {
    expect(root.rewrites[0]).toEqual({ source: '/c', destination: '/cli/install.sh' })
    const spa = root.rewrites.find((r) => r.destination === '/index.html')
    const re = new RegExp(`^${spa.source}$`)
    expect(re.test('/c')).toBe(false)
    expect(re.test('/cli/install.sh')).toBe(false)
    expect(re.test('/chat')).toBe(true)
  })
})
