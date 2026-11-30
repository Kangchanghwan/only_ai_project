import { describe, it, expect } from 'vitest'
import { diffFolder } from './folderDiff'

const item = (relPath, size, lastModified) => ({ relPath, file: { size, lastModified } })

describe('diffFolder', () => {
  it('새 파일은 add', () => {
    const d = diffFolder({}, [item('a.txt', 1, 10)])
    expect(d.add.map((x) => x.relPath)).toEqual(['a.txt'])
    expect(d.change).toEqual([])
    expect(d.remove).toEqual([])
  })
  it('크기나 수정 시각이 바뀌면 change', () => {
    const prev = { 'a.txt': { size: 1, lastModified: 10, fileName: 'x1' }, 'b.txt': { size: 2, lastModified: 20, fileName: 'x2' } }
    const d = diffFolder(prev, [item('a.txt', 5, 10), item('b.txt', 2, 21)])
    expect(d.change.map((x) => x.relPath)).toEqual(['a.txt', 'b.txt'])
    expect(d.add).toEqual([])
  })
  it('같으면 아무것도 없다', () => {
    const prev = { 'a.txt': { size: 1, lastModified: 10, fileName: 'x1' } }
    expect(diffFolder(prev, [item('a.txt', 1, 10)])).toEqual({ add: [], change: [], remove: [] })
  })
  it('사라진 파일은 remove 에 저장된 파일명과 함께 나온다', () => {
    const prev = { 'sub/a.txt': { size: 1, lastModified: 10, fileName: 'x1' } }
    expect(diffFolder(prev, []).remove).toEqual([{ relPath: 'sub/a.txt', fileName: 'x1' }])
  })
  it('경로가 다르면 같은 이름이어도 다른 파일', () => {
    const prev = { 'a.txt': { size: 1, lastModified: 10, fileName: 'x1' } }
    const d = diffFolder(prev, [item('sub/a.txt', 1, 10)])
    expect(d.add).toHaveLength(1)
    expect(d.remove).toHaveLength(1)
  })
})
