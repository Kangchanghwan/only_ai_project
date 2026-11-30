import { describe, it, expect, vi } from 'vitest'
import { applyFileMessage } from './applyFileMessage'

describe('applyFileMessage 내용 지문(h)', () => {
  const base = { type: 'file-uploaded', roomId: 'r', url: 'u', size: 1, created: 'c' }
  it('올바른 h 는 목록 항목에 실린다 (단건·배치·잠금)', () => {
    const addFile = vi.fn(() => true)
    const h = 'a'.repeat(64)
    applyFileMessage({ ...base, fileName: 'f', h }, { addFile })
    applyFileMessage({ type: 'file-uploaded', roomId: 'r', files: [{ ...base, fileName: 'g', h }] }, { addFile })
    applyFileMessage({ type: 'file-uploaded', roomId: 'r', locked: true, fileName: 'L', size: 1, created: 'c', h }, { addFile })
    expect(addFile.mock.calls.map((c) => c[0].h)).toEqual([h, h, h])
  })
  it('형식이 틀린 h 는 버린다', () => {
    const addFile = vi.fn(() => true)
    applyFileMessage({ ...base, fileName: 'f', h: 'zzz' }, { addFile })
    expect(addFile.mock.calls[0][0].h).toBeUndefined()
  })
})
