import { describe, it, expect } from 'vitest'
import { canConvertToPdf, convertKindOf, pdfNameFor } from './convertPdf'

describe('canConvertToPdf', () => {
  it.each(['a.hwp', 'a.HWPX', 'a.docx', 'a.doc', 'a.xlsx', 'a.xls', 'a.pptx', 'a.ppt', 'a.jpg', 'a.JPEG', 'a.png', 'a.webp'])('%s 는 변환 대상', (n) => expect(canConvertToPdf(n)).toBe(true))
  it.each(['a.pdf', 'a.txt', 'a.gif', 'a.mp4', 'noext', '', null])('%s 는 대상 아님', (n) => expect(canConvertToPdf(n)).toBe(false))
})
describe('convertKindOf', () => {
  it('편집기 종류', () => {
    expect(convertKindOf('a.hwp')).toBe('hwp')
    expect(convertKindOf('a.xlsx')).toBe('office')
    expect(convertKindOf('a.png')).toBe('media')
    expect(convertKindOf('a.pdf')).toBe(null)
  })
})
describe('pdfNameFor', () => {
  it('확장자만 .pdf 로', () => expect(pdfNameFor('보고서.v2.docx')).toBe('보고서.v2.pdf'))
  it('같은 이름이 있으면 (1), (2)', () => {
    expect(pdfNameFor('a.docx', ['a.pdf'])).toBe('a (1).pdf')
    expect(pdfNameFor('a.docx', ['A.PDF', 'a (1).pdf'])).toBe('a (2).pdf')
  })
  it('서버 저장 이름(공백→_)으로 겹쳐도 피한다', () => {
    expect(pdfNameFor('my file.png', ['my_file.pdf'])).toBe('my file (1).pdf')
  })
})
