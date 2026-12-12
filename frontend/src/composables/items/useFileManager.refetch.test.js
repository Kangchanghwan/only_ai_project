import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useFileManager } from './useFileManager'
import { r2Service } from '../../services/r2Service'

vi.mock('../../services/r2Service', () => ({ r2Service: { loadFiles: vi.fn() } }))

const f = (name, created = '2026-01-01T00:00:00Z') => ({ name, url: 'u/' + name, size: 1, created })
const deferred = () => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b }); return { p, res, rej } }

describe('목록 재조회가 보이는 목록을 비우지 않는다', () => {
  let fm
  beforeEach(async () => {
    vi.resetAllMocks()
    fm = useFileManager()
    fm.clearFiles()
    r2Service.loadFiles.mockResolvedValue({ files: [f('a.txt')], nextToken: null })
    await fm.loadFilesFromRooms(['r1'])
    expect(fm.files.value.map(x => x.name)).toEqual(['a.txt'])
  })

  it('조회가 실패(토큰 만료·일시 오류)해도 기존 목록을 그대로 둔다', async () => {
    r2Service.loadFiles.mockRejectedValue(new Error('401'))
    await fm.loadFilesFromRooms(['r1'])
    expect(fm.files.value.map(x => x.name)).toEqual(['a.txt'])
  })
  it('한 룸만 실패하면 그 룸의 파일은 남고 성공한 룸은 새로 반영된다', async () => {
    r2Service.loadFiles.mockImplementation(async (rid) => ({ files: [f(rid === 'r1' ? 'a.txt' : 'b.txt')], nextToken: null }))
    await fm.loadFilesFromRooms(['r1', 'r2'])
    r2Service.loadFiles.mockImplementation(async (rid) => {
      if (rid === 'r1') throw new Error('500')
      return { files: [f('b2.txt')], nextToken: null }
    })
    await fm.loadFilesFromRooms(['r1', 'r2'])
    expect(fm.files.value.map(x => x.name).sort()).toEqual(['a.txt', 'b2.txt'])
  })
  it('재조회 중에도 목록은 유지되고, 오래된 응답은 최신 응답을 덮어쓰지 못한다', async () => {
    const d1 = deferred(), d2 = deferred()
    r2Service.loadFiles.mockReturnValueOnce(d1.p).mockReturnValueOnce(d2.p)
    const p1 = fm.loadFilesFromRooms(['r1'])
    const p2 = fm.loadFilesFromRooms(['r1'])
    expect(fm.files.value.map(x => x.name)).toEqual(['a.txt'])
    d2.res({ files: [f('new.txt')], nextToken: null }); await p2
    d1.res({ files: [f('old.txt')], nextToken: null }); await p1
    expect(fm.files.value.map(x => x.name)).toEqual(['new.txt'])
  })
  it('조회 중 소켓으로 온 업로드·삭제는 결과 위에 다시 적용된다', async () => {
    const d = deferred()
    r2Service.loadFiles.mockReturnValueOnce(d.p)
    const p = fm.loadFilesFromRooms(['r1'])
    fm.addFile({ name: 'live.txt', url: 'u', size: 1, created: '2026-02-01T00:00:00Z', roomId: 'r1' })
    fm.removeFile('r1', 'a.txt')
    d.res({ files: [f('a.txt')], nextToken: null }); await p
    expect(fm.files.value.map(x => x.name)).toEqual(['live.txt'])
  })
})
