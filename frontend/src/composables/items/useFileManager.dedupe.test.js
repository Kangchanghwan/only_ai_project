import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useFileManager } from './useFileManager'
import { r2Service } from '../../services/r2Service'

vi.mock('../../services/r2Service', () => ({
  r2Service: { loadFiles: vi.fn(), uploadFile: vi.fn(), deleteFile: vi.fn(), deleteAllFiles: vi.fn(), getFileUrl: vi.fn(), getRoomTotalSize: vi.fn() }
}))

const listed = (name) => ({ name, url: `https://x/${name}`, created: '2026-01-01T00:00:00.000Z', size: 1, type: 'text/plain' })

describe('useFileManager 같은 목록 요청 합치기', () => {
  beforeEach(() => { vi.resetAllMocks() })

  it('ip/global 요청이 오는 중에 전체를 다시 부르면 같은 방은 한 번만 요청하고 새 방만 더 요청한다', async () => {
    const resolvers = {}
    r2Service.loadFiles.mockImplementation((roomId) => new Promise((r) => { resolvers[roomId] = r }))
    const fm = useFileManager()
    const first = fm.loadFilesFromRooms(['ip1', 'room-shared'], { limit: 50 })
    const second = fm.loadFilesFromRooms(['ip1', 'room-shared', 'g1'], { limit: 50, reuseInflight: true })
    expect(r2Service.loadFiles.mock.calls.map((c) => c[0])).toEqual(['ip1', 'room-shared', 'g1'])
    resolvers.ip1({ files: [listed('a')], nextToken: null })
    resolvers['room-shared']({ files: [], nextToken: null })
    resolvers.g1({ files: [listed('b')], nextToken: null })
    await Promise.all([first, second])
    expect(fm.files.value.map((f) => `${f.roomId}::${f.name}`).sort()).toEqual(['g1::b', 'ip1::a'])
  })

  it('reuseInflight 없이 다시 부르면 항상 새로 요청한다(오래된 응답이 최신을 덮지 못하는 보장)', async () => {
    r2Service.loadFiles.mockImplementation(() => new Promise(() => {}))
    const fm = useFileManager()
    fm.loadFilesFromRooms(['ip1'], { limit: 50 })
    fm.loadFilesFromRooms(['ip1'], { limit: 50 })
    expect(r2Service.loadFiles).toHaveBeenCalledTimes(2)
  })

  it('응답이 끝난 뒤의 새 조회는 다시 요청한다(목록 갱신 유지)', async () => {
    r2Service.loadFiles.mockResolvedValue({ files: [listed('a')], nextToken: null })
    const fm = useFileManager()
    await fm.loadFilesFromRooms(['ip1'], { limit: 50 })
    await fm.loadFilesFromRooms(['ip1'], { limit: 50 })
    expect(r2Service.loadFiles).toHaveBeenCalledTimes(2)
  })

  it('옵션이 다르면(다음 쪽 등) 합치지 않는다', async () => {
    r2Service.loadFiles.mockImplementation(() => new Promise(() => {}))
    const fm = useFileManager()
    fm.loadFilesFromRooms(['ip1'], { limit: 50 })
    fm.loadFilesFromRooms(['ip1'], { limit: 50, continuationToken: 't' })
    expect(r2Service.loadFiles).toHaveBeenCalledTimes(2)
  })
})
