// 기준선(7단계에서 갱신): 목록 아래 얇은 줄의 개수 문구(텍스트 N · 파일 M, 단위 글자 없음)
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../i18n/index.js'
import FileListHeader from '../components/mobile/FileListHeader.vue'

const label = (props) => mount(FileListHeader, { props, global: { plugins: [i18n] } }).get('[data-testid="file-count"]').text()
describe('기준선: 목록 하단 줄 개수', () => {
  it('파일만 / 텍스트만 / 둘 다 / 없음', () => {
    expect(label({ count: 3 })).toBe('텍스트 0 · 파일 3')
    expect(label({ count: 0, textCount: 2 })).toBe('텍스트 2 · 파일 0')
    expect(label({ count: 3, textCount: 2 })).toBe('텍스트 2 · 파일 3')
  })
})
