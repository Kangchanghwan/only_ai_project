import { describe, it, expect } from 'vitest'
import { storedNameOf, editorKindOf, isEditableName, savedName, baseNameOf } from './editTarget'

describe('editorKindOf', () => {
  it.each(['a.hwp', 'a.HWPX', 'b.Hwp'])('한글 %s', (n) => expect(editorKindOf(n)).toBe('hwp'))
  it.each(['a.docx', 'a.XLSX', 'a.pptx', 'a.doc', 'a.xls', 'a.ppt', 'a.PDF'])('오피스 %s', (n) => expect(editorKindOf(n)).toBe('office'))
  it.each(['a.txt', 'a.MD', 'b.Csv'])('글 %s', (n) => { expect(editorKindOf(n)).toBe('text'); expect(isEditableName(n)).toBe(true) })
  it.each(['a.png', 'a.log', 'hwp', 'a.hwp.bak', '', null, undefined, 'a.docm'])('대상 아님 %s', (n) => {
    expect(editorKindOf(n)).toBeNull()
    expect(isEditableName(n)).toBe(false)
  })
})

describe('savedName', () => {
  it('원래 이름 그대로, 확장자는 export ext', () => {
    expect(savedName('보고서.hwp', 'hwp')).toBe('보고서.hwp')
    expect(savedName('a.doc', 'docx')).toBe('a.docx')
    expect(savedName('a.PPT', 'pptx')).toBe('a.pptx')
  })
  it('서버 정규화 모양 (공백 → _, 괄호 제거)', () => {
    expect(savedName('분기 보고서 (최종).docx', 'docx')).toBe('분기_보고서_최종.docx')
    expect(storedNameOf('cs-edit-test (수정).docx')).toBe('cs-edit-test_수정.docx')
  })
  it('baseNameOf', () => { expect(baseNameOf('x.y.docx')).toBe('x.y'); expect(baseNameOf('noext')).toBe('noext') })
})

import { mediaToolOf, canEditOn, MEDIA_PHONE_OK } from './editTarget'

describe('media 편집 대상', () => {
  it.each([['a.JPG', 'photo'], ['a.jpeg', 'photo'], ['a.png', 'photo'], ['a.webp', 'photo'], ['a.mp4', 'video'], ['a.MOV', 'video'], ['a.webm', 'video'], ['a.m4v', 'video'], ['a.gif', null], ['a.txt', null], ['', null], [null, null]])('mediaToolOf %s', (n, t) => expect(mediaToolOf(n)).toBe(t))
  it('폰 허용 표', () => expect(MEDIA_PHONE_OK).toEqual({ photo: true, video: false, sign: true }))
  it.each([
    ['a.hwp', false, true], ['a.hwp', true, true], ['a.docx', false, true], ['a.docx', true, true], ['a.pdf', true, true], ['a.xlsx', true, true],
    ['a.jpg', false, true], ['a.jpg', true, true], ['a.mp4', false, true], ['a.mp4', true, false],
    ['a.txt', false, true], ['a.csv', true, true], ['a.log', false, false], ['a.log', true, false], ['a.gif', true, false],
  ])('canEditOn(%s, phone=%s) = %s', (n, phone, ok) => expect(canEditOn(n, phone)).toBe(ok))
})

describe('storedNameOf: 서버와 같은 규칙', () => {
  it('한글·영문이 아닌 글자도 남긴다', () => {
    expect(storedNameOf('資料 会議.pdf')).toBe('資料_会議.pdf')
    expect(storedNameOf('отчёт (1).pdf')).toBe('отчёт_1.pdf')
  })
})
