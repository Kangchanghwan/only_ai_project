import { describe, it, expect } from 'vitest'
import ko from '../../i18n/locales/ko.json'
const mods = import.meta.glob('../../i18n/locales/*.json', { eager: true })

describe('선택 삭제 확인 문구 (24개 로캘)', () => {
  it('ko: 파일/텍스트/항목 문구가 따로 있다', () => {
    expect(ko.mobile.confirmDeleteBody).toMatch(/파일/)
    expect(ko.mobile.confirmDeleteBodyTexts).toMatch(/텍스트 \{n\}개/)
    expect(ko.mobile.confirmDeleteBodyItems).toMatch(/항목 \{n\}개/)
    expect(ko.mobile.confirmDeleteTitleTexts).toMatch(/텍스트/)
    expect(ko.mobile.confirmDeleteTitleItems).toMatch(/항목/)
  })
  it('모든 로캘에 새 키 4개가 있고 {n}을 보존한다', () => {
    const files = Object.keys(mods)
    expect(files.length).toBe(24)
    for (const f of files) {
      const m = (mods[f].default || mods[f]).mobile
      for (const k of ['confirmDeleteBodyTexts', 'confirmDeleteBodyItems']) expect(m[k], f + k).toContain('{n}')
      for (const k of ['confirmDeleteTitleTexts', 'confirmDeleteTitleItems']) expect(m[k], f + k).toBeTruthy()
    }
  })
})
