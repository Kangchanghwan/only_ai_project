import { describe, it, expect } from 'vitest'
import { useSelection } from './useSelection.js'

const f = (n) => ({ roomId: 'r', name: n })
const t = (id) => ({ id })
// 화면 순서: 텍스트1, 파일A, 텍스트2, 파일B, 텍스트3
const mk = () => {
  const props = { scope: 'ip', files: [f('A'), f('B')], texts: [t('1'), t('2'), t('3')] }
  const order = () => ['text:1', 'file:r::A', 'text:2', 'file:r::B', 'text:3']
  return useSelection(props, order)
}
const shift = () => ({ shiftKey: true })

describe('useSelection Shift 범위 (파일·텍스트 통합 순서)', () => {
  it('텍스트 1 선택 후 텍스트 3 Shift 클릭 → 사이 파일·텍스트 모두 선택', () => {
    const s = mk()
    s.toggleTextSelection(t('1'), {})
    s.toggleTextSelection(t('3'), shift())
    expect([...s.selectedTexts.value].sort()).toEqual(['1', '2', '3'])
    expect([...s.selectedFiles.value].sort()).toEqual(['r::A', 'r::B'])
  })
  it('파일에서 시작해 텍스트로 끝나는 범위, 거꾸로도 동작', () => {
    const s = mk()
    s.toggleFileSelection(f('B'), {})
    s.toggleTextSelection(t('1'), shift())
    expect([...s.selectedTexts.value].sort()).toEqual(['1', '2'])
    expect([...s.selectedFiles.value].sort()).toEqual(['r::A', 'r::B'])
  })
  it('Shift 없이 누르면 그 항목만 토글', () => {
    const s = mk()
    s.toggleTextSelection(t('1'), {})
    s.toggleTextSelection(t('3'), {})
    expect([...s.selectedTexts.value].sort()).toEqual(['1', '3'])
    expect(s.selectedFiles.value.size).toBe(0)
  })
})
