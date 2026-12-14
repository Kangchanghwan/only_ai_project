import { describe, it, expect } from 'vitest'

const files = import.meta.glob('./locales/*.json', { eager: true })

describe('버튼 문구 끝 ›는 화살표 부품으로 옮겼다 (24개 로케일)', () => {
  const names = Object.keys(files)
  it('로케일 24개', () => expect(names).toHaveLength(24))
  for (const n of names) {
    it(`${n}: mobile.helpHint · inviteCard.otherNetwork 에 › ‹ 가 없다`, () => {
      const j = files[n].default ?? files[n]
      for (const v of [j.mobile.helpHint, j.inviteCard.otherNetwork]) {
        expect(typeof v).toBe('string')
        expect(v).not.toMatch(/[›‹]/)
        expect(v).toBe(v.trim())
      }
    })
  }
})
