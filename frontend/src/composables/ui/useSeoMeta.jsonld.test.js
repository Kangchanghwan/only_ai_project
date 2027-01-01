import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { applySeoMeta, langTagFor } from './useSeoMeta'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const localesDir = join(root, 'src/i18n/locales')
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/

/** index.html 원본의 JSON-LD script 태그만 head에 넣는다 */
function loadRealJsonLd() {
  const html = readFileSync(join(root, 'index.html'), 'utf8')
  const scripts = html.match(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g)
  document.head.innerHTML = scripts.join('\n')
}

const ld = (id) => JSON.parse(document.querySelector(`script#${id}`).textContent)
const allLdText = () => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join('\n')

function featuresOf(msgs) {
  return [1, 2, 3, 4, 5, 6, 7].map((n) => msgs.seo[`feature${n}`]).filter(Boolean)
}

describe('구조화 데이터(JSON-LD) 언어별 교체', () => {
  beforeEach(loadRealJsonLd)

  it('index.html에 Organization·WebSite·WebApplication·FAQ 블록 id가 있다', () => {
    for (const id of ['ld-org', 'ld-website', 'ld-webapp', 'ld-faq']) {
      expect(document.querySelector(`script#${id}`), id).not.toBeNull()
    }
  })

  it('ko는 index.html 원본 JSON-LD를 그대로 둔다', () => {
    const before = allLdText()
    applySeoMeta({ locale: 'ko', title: 'K', description: 'KD', pathname: '/', features: ['X'] })
    expect(allLdText()).toBe(before)
  })

  it('en은 별칭을 빼고 설명·기능 목록·inLanguage를 영어로 바꾼다', () => {
    applySeoMeta({ locale: 'en', title: 'T', description: 'EN-DESC', pathname: '/en/', features: ['F1', 'F2'] })
    expect(ld('ld-org').alternateName).toBeUndefined()
    expect(ld('ld-website')).toMatchObject({ description: 'EN-DESC', inLanguage: 'en-US' })
    expect(ld('ld-website').alternateName).toBeUndefined()
    expect(ld('ld-webapp')).toMatchObject({ description: 'EN-DESC', inLanguage: 'en-US', featureList: ['F1', 'F2'] })
    expect(ld('ld-webapp').alternateName).toBeUndefined()
    // 나머지 필드는 그대로
    expect(ld('ld-webapp').name).toBe('Clipboard Share')
    expect(ld('ld-org').logo.url).toContain('apple-touch-icon')
  })

  it('기능 목록 번역이 없으면 한국어 목록을 남기지 않고 뺀다', () => {
    applySeoMeta({ locale: 'en', title: 'T', description: 'D', pathname: '/en/', features: [] })
    expect(ld('ld-webapp').featureList).toBeUndefined()
  })

  it('langTagFor는 BCP 47 태그를 준다', () => {
    expect(langTagFor('ja')).toBe('ja-JP')
    expect(langTagFor('pt')).toBe('pt-BR')
  })

  it('모든 언어 파일에 기능 목록 7개가 있고, ko 파일 목록은 index.html 원본과 같다', () => {
    const koHtml = ld('ld-webapp').featureList
    for (const f of readdirSync(localesDir).filter((n) => n.endsWith('.json'))) {
      const msgs = JSON.parse(readFileSync(join(localesDir, f), 'utf8'))
      const feats = featuresOf(msgs)
      expect(feats, f).toHaveLength(7)
      for (const s of feats) expect(s, `${f}: vue-i18n 특수문자`).not.toMatch(/[|@{}]/)
      if (f === 'ko.json') expect(feats).toEqual(koHtml)
    }
  })

  it('한국어가 아닌 모든 언어에서 적용 후 JSON-LD 전체(FAQ 포함)에 한글이 없다', () => {
    for (const f of readdirSync(localesDir).filter((n) => n.endsWith('.json') && n !== 'ko.json')) {
      loadRealJsonLd()
      const code = f.slice(0, -5)
      const msgs = JSON.parse(readFileSync(join(localesDir, f), 'utf8'))
      const faq = msgs.landing?.faq1q
        ? [1, 2, 3, 4, 5].map((n) => ({ q: msgs.landing[`faq${n}q`], a: msgs.landing[`faq${n}a`] }))
        : undefined
      applySeoMeta({ locale: code, title: 'T', description: msgs.seo.description, pathname: `/${code}/`, faq, features: featuresOf(msgs) })
      // FAQ 번역이 없는 로케일은 FAQ 블록을 건드리지 않으므로 나머지 세 블록만 본다
      const blocks = faq ? allLdText() : ['ld-org', 'ld-website', 'ld-webapp'].map((id) => JSON.stringify(ld(id))).join('\n')
      expect(HANGUL.test(blocks), `${code}: JSON-LD에 한글`).toBe(false)
    }
  })
})
