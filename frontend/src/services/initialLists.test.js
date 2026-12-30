import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  INITIAL_LIST_TIMEOUT_MS, beginInitialLists, initialListRequest, receiveInitialLists,
  setInitialListScope, takeInitialFiles, takeInitialTexts
} from './initialLists.js'
import { r2Service } from './r2Service.js'
import { textQueueService } from './textQueueService.js'
import { useFileManager } from '../composables/items/useFileManager.js'

const LISTS = { texts: ['ip', 'g'], files: { roomId: 'ip', limit: 50 } }
const FILE = { name: '1-a.png', url: 'https://r2/1-a.png', size: 3, lastModified: '2026-12-30T00:00:00.000Z' }
const json = (body) => ({ ok: true, status: 200, json: async () => body })

describe('접속 직후의 첫 목록', () => {
  let fetchMock
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    fetchMock = vi.spyOn(r2Service, 'fetchWithRoomAuth').mockResolvedValue(json({ files: [], texts: [], nextToken: null }))
  })
  afterEach(() => { beginInitialLists(undefined); setInitialListScope(null); vi.useRealTimers(); vi.restoreAllMocks() })

  it('보고 있는 방이 ip·global일 때만 파일 목록을 요청한다', () => {
    expect(initialListRequest()).toEqual({})
    setInitialListScope(() => 'ip')
    expect(initialListRequest()).toEqual({ files: 'ip' })
    setInitialListScope(() => 'prv:prv-1')
    expect(initialListRequest()).toEqual({})
  })

  it('예고된 목록이 오면 REST 요청 없이 쓴다', async () => {
    beginInitialLists(LISTS)
    const texts = textQueueService.list('ip')
    const files = r2Service.loadFiles('ip', { limit: 50 })
    receiveInitialLists({ texts: { ip: [{ textId: 't1' }], g: [] } })
    receiveInitialLists({ files: { roomId: 'ip', body: { files: [FILE], nextToken: 'n' } } })
    expect(await texts).toEqual([{ textId: 't1' }])
    expect(await files).toEqual({ files: [expect.objectContaining({ name: '1-a.png', created: FILE.lastModified, type: 'image/png' })], nextToken: 'n' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('예고가 없으면(구버전 백엔드) 바로 REST로 받는다', async () => {
    beginInitialLists(undefined)
    await r2Service.loadFiles('ip', { limit: 50 })
    await textQueueService.list('ip')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('오지 않거나 실패를 알리면 REST로 받는다', async () => {
    beginInitialLists(LISTS)
    const late = textQueueService.list('ip')
    const failed = r2Service.loadFiles('ip', { limit: 50 })
    receiveInitialLists({ files: { roomId: 'ip', body: null } })
    await failed
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(INITIAL_LIST_TIMEOUT_MS)
    await late
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('등록 직후에 시작하지 않은 조회는 첫 목록을 쓰지 않는다', async () => {
    beginInitialLists(LISTS)
    await vi.advanceTimersByTimeAsync(0)
    expect(takeInitialTexts('ip')).toBe(null)
    beginInitialLists(LISTS)
    receiveInitialLists({ texts: { ip: [], g: [] } })
    expect(takeInitialFiles('ip', 50)).toBe(null)
  })

  it('다시 등록되면 이전 연결에서 기다리던 조회는 REST로 넘어간다', async () => {
    beginInitialLists(LISTS)
    const waiting = takeInitialFiles('ip', 50)
    beginInitialLists(LISTS)
    expect(await waiting).toBe(null)
  })

  it('목록을 기다리는 동안 추가·삭제된 파일이 그대로 반영된다', async () => {
    const fm = useFileManager()
    beginInitialLists(LISTS)
    const loading = fm.loadFilesFromRooms(['ip'], { limit: 50 })
    fm.addFile({ roomId: 'ip', name: '2-new.png', size: 1, created: '2026-12-30T00:01:00.000Z' })
    fm.removeFile('ip', '1-a.png')
    receiveInitialLists({ files: { roomId: 'ip', body: { files: [FILE, { ...FILE, name: '0-old.png' }], nextToken: null } } })
    await loading
    expect(fm.files.value.map((f) => f.name)).toEqual(['2-new.png', '0-old.png'])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
