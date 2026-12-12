import { describe, it, expect } from 'vitest'
import ko from '../../i18n/locales/ko.json'
import { readdirSync, readFileSync } from 'fs'

describe('선택 삭제 확인 문구 (24개 로캘)', () => {
  it('ko: 파일/텍스트/항목 문구가 따로 있다', () => {
    expect(ko.mobile.confirmDeleteBody).toMatch(/파일/)
    expect(ko.mobile.confirmDeleteBodyTexts).toMatch(/텍스트 \{n\}개/)
    expect(ko.mobile.confirmDeleteBodyItems).toMatch(/항목 \{n\}개/)
    expect(ko.mobile.confirmDeleteTitleTexts).toMatch(/텍스트/)
    expect(ko.mobile.confirmDeleteTitleItems).toMatch(/항목/)
  })
  it('모든 로캘에 새 키 4개가 있고 {n}을 보존한다', () => {
    const dir = new URL('../../i18n/locales/', import.meta.url)
    const files = readdirSync(dir).filter((x) => x.endsWith('.json'))
    expect(files.length).toBe(24)
    for (const f of files) {
      const m = JSON.parse(readFileSync(new URL(f, dir), 'utf8')).mobile
      for (const k of ['confirmDeleteBodyTexts', 'confirmDeleteBodyItems']) expect(m[k], f + k).toContain('{n}')
      for (const k of ['confirmDeleteTitleTexts', 'confirmDeleteTitleItems']) expect(m[k], f + k).toBeTruthy()
    }
  })
})
