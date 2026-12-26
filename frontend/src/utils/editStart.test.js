import { describe, it, expect } from 'vitest'
import { editStartTools, parseEditStart } from './editStart'

describe('편집 시작 규칙', () => {
  it('PC 는 문서·사진·영상, 폰은 영상 없이 글자 수정', () => {
    expect(editStartTools(false).map((t) => t.key)).toEqual(['doc', 'photo', 'video'])
    const phone = editStartTools(true)
    expect(phone.map((t) => t.key)).toEqual(['doc', 'photo'])
    expect(phone[0]).toMatchObject({ label: 'editStart.docPhone', accept: '' })
  })
  it('?edit= 은 정해진 값만 받는다', () => {
    expect(parseEditStart('?edit=doc&utm=x')).toBe('doc')
    expect(parseEditStart('?edit=video')).toBe('video')
    expect(parseEditStart('?edit=javascript:1')).toBe(null)
    expect(parseEditStart('')).toBe(null)
  })
})
