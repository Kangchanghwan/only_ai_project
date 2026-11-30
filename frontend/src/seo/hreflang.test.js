// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const O = 'https://www.clipboardapp.org'
const HOMES = { ko: '/', en: '/en/', ja: '/ja/', ru: '/ru/', zh: '/zh/', vi: '/vi/', es: '/es/', pt: '/pt/', it: '/it/', id: '/id/', de: '/de/', fr: '/fr/', tr: '/tr/', hi: '/hi/', th: '/th/' }
const EXPECTED = { ...Object.fromEntries(Object.entries(HOMES).map(([l, p]) => [l, O + p])), 'x-default': O + '/en/' }

const alternates = (html) =>
  Object.fromEntries([...html.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]))

describe('홈 hreflang 묶음', () => {
  it('index.html: 15개 언어 + x-default는 영어(/en/)', () => {
    expect(alternates(read('index.html'))).toEqual(EXPECTED)
  })

  it('sitemap.xml: 6개 홈 URL 모두 같은 묶음을 가진다', () => {
    const xml = read('public/sitemap.xml')
    for (const p of Object.values(HOMES)) {
      const m = xml.match(new RegExp(`<url>\\s*<loc>${O + p}</loc>[\\s\\S]*?</url>`))
      expect(m, p).not.toBeNull()
      expect(alternates(m[0]), p).toEqual(EXPECTED)
    }
  })

  it('가이드 인덱스(ko↔en) x-default는 영어 쪽이다', () => {
    for (const f of ['public/guide/index.html', 'public/en/guide/index.html']) {
      expect(alternates(read(f))['x-default']).toBe(O + '/en/guide/')
    }
  })

  it('llms.txt에 zh·vi 홈이 있다', () => {
    const t = read('public/llms.txt')
    expect(t).toContain(`(${O}/zh/)`)
    expect(t).toContain(`(${O}/vi/)`)
  })
})

describe('신규 언어 SEO 제목', () => {
  it.each([
    ['es', 'ortapapeles online'], ['pt', 'rea de transfer'], ['it', 'ppunti online'], ['id', 'lipboard online'],
    ['de', 'nline-Zwischenablage'], ['fr', 'resse-papiers en ligne'], ['tr', 'evrimiçi pano'],
    ['hi', 'ऑनलाइन क्लिपबोर्ड'], ['th', 'คลิปบอร์ดออนไลน์']
  ])('%s', (n, term) => {
    const s = JSON.parse(read(`src/i18n/locales/${n}.json`)).seo
    expect(s.title).toContain(term)
    expect(s.title.length).toBeLessThanOrEqual(64)
    expect(s.description.length).toBeLessThanOrEqual(160)
  })

  const load = (n) => JSON.parse(read(`src/i18n/locales/${n}.json`)).seo
  it('zh', () => {
    const s = load('zh')
    expect(s.title).toContain('在线剪贴板')
    expect(s.title).toContain('文件传输')
    expect(s.description.length).toBeLessThanOrEqual(160)
  })
  it('vi', () => {
    const s = load('vi')
    expect(s.title.toLowerCase()).toContain('clipboard online')
    expect(s.title).toContain('chuyển file điện thoại sang máy tính')
    expect(s.description.length).toBeLessThanOrEqual(160)
  })
})

describe('홈 전용 언어 번역 키', () => {
  const flat = (o, p = '', r = []) => {
    for (const k in o) typeof o[k] === 'object' ? flat(o[k], p + k + '.', r) : r.push(p + k)
    return r
  }
  it('en의 모든 키를 가진다', () => {
    const en = flat(JSON.parse(read('src/i18n/locales/en.json')))
    for (const n of ['zh', 'vi', 'es', 'pt', 'it', 'id', 'de', 'fr', 'tr', 'hi', 'th']) {
      const have = new Set(flat(JSON.parse(read(`src/i18n/locales/${n}.json`))))
      expect(en.filter((k) => !have.has(k)), n).toEqual([])
    }
  })
})
