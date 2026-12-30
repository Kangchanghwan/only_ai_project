import { it, expect } from 'vitest'
import { draftAfterSent } from './sentDraft'
it('보낸 글만 지우고 이어서 쓴 글은 남긴다', () => {
  expect(draftAfterSent(' 안녕 ', '안녕')).toBe('')
  expect(draftAfterSent('안녕\n하나 더', '안녕')).toBe('하나 더')
  expect(draftAfterSent('다른 글', '안녕')).toBe('다른 글')
})
