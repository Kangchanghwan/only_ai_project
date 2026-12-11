// 구조 정리 전 기준선: 목록 머리줄 개수 문구(텍스트 N개 · 파일 M개)
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../i18n/index.js'
import FileListHeader from '../components/mobile/FileListHeader.vue'

const label = (props) => mount(FileListHeader, { props, global: { plugins: [i18n] } }).get('[data-testid="file-count"]').text()
describe('기준선: 목록 머리줄 개수', () => {
  it('파일만 / 텍스트만 / 둘 다 / 없음', () => {
    expect(label({ count: 3 })).toBe('파일 3개')
    expect(label({ count: 0, textCount: 2 })).toBe('텍스트 2개')
    expect(label({ count: 3, textCount: 2 })).toBe('텍스트 2개 · 파일 3개')
    expect(label({ count: 0, textCount: 0 })).toBeTruthy()
  })
})
