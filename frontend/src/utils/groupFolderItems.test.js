import { describe, it, expect } from 'vitest'
import { groupFolderItems, FOLDER_PREVIEW_LIMIT } from './groupFolderItems'

const mk = (name, ts, folder) => ({
  kind: 'file', key: 'file:' + name, ts,
  file: { name, roomId: 'r', created: ts, ...(folder ? { folder } : {}) }
})
const F = (path, id = 'f1') => ({ id, path, root: path[0], status: 'live' })
const text = (id, ts) => ({ kind: 'text', key: 'text:' + id, ts, text: { id } })

describe('groupFolderItems', () => {
  it('폴더 데이터가 없으면 입력 배열 그대로', () => {
    const items = [mk('a', 3), text('t', 2), mk('b', 1)]
    expect(groupFolderItems(items)).toBe(items)
  })

  it('하위 폴더는 중첩하지 않고 경로별 별도 테두리, 경로 순으로 붙는다', () => {
    const out = groupFolderItems([
      mk('p1', 9, F(['수업', '사진'])),
      mk('g1', 8, F(['수업', '2학년'])),
      mk('r1', 7, F(['수업']))
    ])
    expect(out.map((x) => x.path.join('/'))).toEqual(['수업', '수업/2학년', '수업/사진'])
    expect(out.every((x) => x.kind === 'folder-frame')).toBe(true)
    expect(out[0].isRoot).toBe(true)
    expect(out[1].isRoot).toBe(false)
    expect(out.map((x) => x.items.length)).toEqual([1, 1, 1])
  })

  it('바로 아래 파일이 없는 경로는 테두리를 만들지 않는다', () => {
    const out = groupFolderItems([mk('r1', 5, F(['수업'])), mk('d', 4, F(['수업', 'a', 'b']))])
    expect(out.map((x) => x.path.join('/'))).toEqual(['수업', '수업/a/b'])
  })

  it('묶음은 가장 최신 파일 시각으로 다른 항목과 섞여 정렬된다', () => {
    const out = groupFolderItems([
      mk('n1', 10),
      mk('f-new', 8, F(['A'])),
      text('t', 6),
      mk('n2', 5),
      mk('f-old', 1, F(['A', 'sub']))
    ])
    expect(out.map((x) => x.key)).toEqual(['file:n1', 'folder:f1:A', 'folder:f1:A/sub', 'text:t', 'file:n2'])
  })

  it('테두리 안은 최신 먼저', () => {
    const out = groupFolderItems([mk('old', 1, F(['A'])), mk('new', 5, F(['A'])), mk('mid', 3, F(['A']))])
    expect(out[0].items.map((i) => i.file.name)).toEqual(['new', 'mid', 'old'])
  })

  it('전체 파일을 담고 total을 알려 준다(5개 제한은 표시 쪽 FOLDER_PREVIEW_LIMIT)', () => {
    const items = Array.from({ length: 8 }, (_, i) => mk('x' + i, 100 - i, F(['A'])))
    const [frame] = groupFolderItems(items)
    expect(FOLDER_PREVIEW_LIMIT).toBe(5)
    expect(frame.total).toBe(8)
    expect(frame.items).toHaveLength(8)
  })

  it('folder.id가 다르면 별도 묶음, 첫 테두리에만 상태 표시', () => {
    const out = groupFolderItems([mk('a', 3, F(['A'], 'x')), mk('b', 2, F(['B'], 'y')), mk('c', 1, F(['A', 's'], 'x'))])
    expect(out.map((x) => x.key)).toEqual(['folder:x:A', 'folder:x:A/s', 'folder:y:B'])
    expect(out.map((x) => x.showStatus)).toEqual([true, false, true])
  })
})
