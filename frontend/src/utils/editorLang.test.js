import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { officeLangOf, koEnLangOf, editorLangOf, OFFICE_LANGS } from './editorLang'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../i18n/locales')
const SITE = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''))

// 사이트 언어 -> office 화면 언어 (표에 적은 것과 같아야 한다)
const OFFICE = {
  ar: 'ar', cs: 'cs', de: 'de', en: 'en', es: 'es', fa: 'en', fr: 'fr', hi: 'en', hu: 'hu', id: 'id', it: 'it', ja: 'ja', ko: 'ko',
  nl: 'nl', pl: 'pl', pt: 'pt', ro: 'ro', ru: 'ru', sv: 'sv', th: 'en', tr: 'tr', uk: 'uk', vi: 'vi', zh: 'zh',
}

describe('사이트 언어 전부', () => {
  it('표에 빠진 사이트 언어가 없다', () => {
    expect(SITE.sort()).toEqual(Object.keys(OFFICE).sort())
  })
  it.each(Object.entries(OFFICE))('office %s -> %s', (site, want) => {
    expect(officeLangOf(site)).toBe(want)
    expect(OFFICE_LANGS).toContain(officeLangOf(site))
  })
  it.each(SITE)('hwp/media %s 는 ko 또는 en', (site) => {
    expect(koEnLangOf(site)).toBe(site === 'ko' ? 'ko' : 'en')
  })
})

describe('지역 표기와 이상한 값', () => {
  it.each([['zh-TW', 'zh-tw'], ['zh-HK', 'zh-tw'], ['zh-Hant', 'zh-tw'], ['zh-CN', 'zh'], ['pt-BR', 'pt'], ['pt-PT', 'pt-pt'], ['ko-KR', 'ko'], ['en_US', 'en'], ['JA', 'ja']])(
    '%s -> %s', (i, o) => expect(officeLangOf(i)).toBe(o))
  it.each([undefined, null, '', 'xx', 5])('알 수 없는 값 %s -> en', (v) => {
    expect(officeLangOf(v)).toBe('en')
    expect(koEnLangOf(v)).toBe('en')
  })
})

describe('editorLangOf', () => {
  it('종류별', () => {
    expect(editorLangOf('office', 'ja')).toBe('ja')
    expect(editorLangOf('hwp', 'ja')).toBe('en')
    expect(editorLangOf('hwp', 'ko')).toBe('ko')
    expect(editorLangOf('media', 'de')).toBe('en')
    expect(editorLangOf('media', 'ko')).toBe('ko')
  })
})
