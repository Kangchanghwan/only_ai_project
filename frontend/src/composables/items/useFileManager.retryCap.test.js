import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useFileManager } from './useFileManager'
import { useFolderShare } from './useFolderShare'
import { r2Service } from '../../services/r2Service'

vi.mock('../../services/r2Service', () => ({
  r2Service: { getUploadUrls: vi.fn(), putToPresignedUrl: vi.fn(), getThumbUrl: vi.fn(() => 't') }
}))
vi.mock('../../utils/analytics', () => ({ trackEvent: vi.fn() }))

const netErr = () => Object.assign(new Error('net'), { code: 'NETWORK' })
const httpErr = (status) => Object.assign(new Error(`${status}`), { status })
const makeFiles = (n) => Array.from({ length: n }, (_, i) => new File(['x'], `f${i}.txt`, { type: 'text/plain', lastModified: 1 }))
const puts = () => r2Service.putToPresignedUrl.mock.calls

describe('작은 파일 재시도 상한 (재시도 폭주 방지)', () => {
  let fm
  let online

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    online = true
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    r2Service.getUploadUrls.mockImplementation(async (_r, files) => files.map((f) => ({ uploadUrl: `https://r2/${f.fileName}`, fileUrl: `https://store/${f.fileName}`, fileName: f.fileName })))
    fm = useFileManager()
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('R2가 막힌 망에서 100개를 올리면 전송은 15번 이하, 나머지는 보내지 않고 실패로 끝난다 (30초 안)', async () => {
    r2Service.putToPresignedUrl.mockRejectedValue(netErr())
    const onError = vi.fn()
    const p = fm.uploadFiles('room', makeFiles(100), { onError })
    await vi.advanceTimersByTimeAsync(30000)
    const res = await p
    expect(puts().length).toBeLessThanOrEqual(15)
    expect(res).toMatchObject({ successCount: 0, failCount: 100, halted: true })
    expect(onError).toHaveBeenCalledTimes(100)
    expect(onError.mock.calls.filter(([, e]) => e.code === 'UPLOAD_HALTED').length).toBeGreaterThanOrEqual(95)
  })

  it('한 파일만 계속 실패하면 3번까지만 보내고 다른 파일은 모두 올라간다', async () => {
    r2Service.putToPresignedUrl.mockImplementation(async (url) => { if (url.endsWith('/f3.txt')) throw httpErr(503) })
    const p = fm.uploadFiles('room', makeFiles(10))
    await vi.advanceTimersByTimeAsync(30000)
    expect(await p).toMatchObject({ successCount: 9, failCount: 1, halted: false })
    expect(puts().filter(([u]) => u.endsWith('/f3.txt'))).toHaveLength(3)
  })

  it('한 번 끊겼다가 되면 성공으로 끝난다', async () => {
    r2Service.putToPresignedUrl.mockRejectedValueOnce(netErr()).mockResolvedValue(undefined)
    const p = fm.uploadFiles('room', makeFiles(1))
    await vi.advanceTimersByTimeAsync(3000)
    expect(await p).toMatchObject({ successCount: 1 })
    expect(puts()).toHaveLength(2)
  })

  it.each([404, 409, 413, 403])('%i는 다시 보내지 않는다', async (status) => {
    r2Service.putToPresignedUrl.mockRejectedValue(httpErr(status))
    const p = fm.uploadFiles('room', makeFiles(1))
    await vi.advanceTimersByTimeAsync(30000)
    expect(await p).toMatchObject({ failCount: 1 })
    expect(puts()).toHaveLength(1)
  })

  it('시간 초과(5분)는 다시 보내지 않는다', async () => {
    r2Service.putToPresignedUrl.mockRejectedValue(Object.assign(new Error('t'), { code: 'TIMEOUT' }))
    const p = fm.uploadFiles('room', makeFiles(1))
    await vi.advanceTimersByTimeAsync(30000)
    await p
    expect(puts()).toHaveLength(1)
  })

  it('재시도를 기다리는 중 취소하면 더 보내지 않는다', async () => {
    r2Service.putToPresignedUrl.mockRejectedValue(netErr())
    let handle
    const onCancel = vi.fn()
    const p = fm.uploadFiles('room', makeFiles(1), { onQueue: (_f, h) => { handle = h }, onCancel })
    await vi.advanceTimersByTimeAsync(500)
    handle.cancel()
    await vi.advanceTimersByTimeAsync(60000)
    expect(await p).toMatchObject({ cancelCount: 1, failCount: 0 })
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(puts()).toHaveLength(1)
  })

  it('오프라인이 되면 기다렸다가 복귀 후 1초 이상 지나 다시 보낸다', async () => {
    r2Service.putToPresignedUrl.mockImplementationOnce(async () => { online = false; throw netErr() }).mockResolvedValue(undefined)
    const p = fm.uploadFiles('room', makeFiles(1))
    await vi.advanceTimersByTimeAsync(30000)
    expect(puts()).toHaveLength(1)
    online = true
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(900)
    expect(puts()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(700)
    expect(puts()).toHaveLength(2)
    expect(await p).toMatchObject({ successCount: 1 })
  })

  describe('폴더 공유', () => {
    let watchCb
    let share
    let win
    let handles
    const HOUR = 60 * 60 * 1000

    async function startFolder(count) {
      handles = []
      const entries = makeFiles(count).map((file) => ({ relPath: file.name, pathParts: ['root'], file }))
      const handle = { name: 'root', queryPermission: async () => 'granted', requestPermission: async () => 'granted' }
      win = Object.assign(new EventTarget(), { location: { search: '' }, showDirectoryPicker() {} })
      share = useFolderShare({
        win,
        fetchFeatures: async () => ['folder-share'],
        idb: { load: async () => null, save: async () => true, clear: async () => true },
        pick: async () => handle,
        scan: async () => ({ entries: [...entries], totalBytes: count, excluded: 0, excludedNames: [], overLimit: false }),
        watch: (_h, cb) => { watchCb = cb; return () => {} },
        genId: () => 'AbCdEfGhIj12',
        getScope: () => 'ip',
        getIpRoomId: () => 'room',
        upload: async (files, o) => {
          const res = await fm.uploadFiles('room', files, {
            folder: o.folder,
            onQueue: (f, h) => { handles.push(h) },
            onComplete: (f, r) => o.onResult(f, r),
            onError: (f, e) => { if (e.code !== 'UPLOAD_HALTED') o.onFailed(f, e) },
            onCancel: (f) => o.onCancelled(f)
          })
          if (res.halted) o.onHalted()
        },
        deleteFile: async () => {},
        register: async () => {},
        unregister: () => {},
        canStart: () => null,
        getDailyRemaining: () => null
      })
      return entries
    }

    it('막힌 망에서 100개 폴더: 감시가 계속 돌아도 1시간 동안 15번 이하', async () => {
      r2Service.putToPresignedUrl.mockRejectedValue(netErr())
      await startFolder(100)
      await runShare()
      for (let i = 0; i < 720; i++) { watchCb?.(); await vi.advanceTimersByTimeAsync(HOUR / 720) }
      expect(puts().length).toBeGreaterThan(0)
      expect(puts().length).toBeLessThanOrEqual(15)
    })

    it('감시가 변화를 알려 주지 않아도 한 번 실패한 파일을 스스로 다시 올린다', async () => {
      r2Service.putToPresignedUrl.mockRejectedValueOnce(netErr()).mockResolvedValue(undefined)
      await startFolder(1)
      await runShare()
      expect(puts()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10000)
      expect(puts()).toHaveLength(2)
      await vi.advanceTimersByTimeAsync(HOUR)
      expect(puts()).toHaveLength(2)
    })

    it('막혀 멈춘 뒤 새 파일이 생기면 10분 간격으로만 다시 해 본다', async () => {
      r2Service.putToPresignedUrl.mockRejectedValue(netErr())
      const entries = await startFolder(100)
      await runShare()
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
      const before = puts().length
      const file = new File(['x'], 'new.txt', { lastModified: 2 })
      entries.push({ relPath: 'new.txt', pathParts: ['root'], file })
      watchCb()
      await vi.advanceTimersByTimeAsync(60 * 1000)
      expect(puts().length).toBe(before)
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
      expect(puts().length).toBeGreaterThan(before)
      expect(puts().length).toBeLessThanOrEqual(before + 5)
    })

    it('사용자가 취소한 파일과 404는 폴더 쪽에서도 다시 보내지 않는다', async () => {
      r2Service.putToPresignedUrl.mockImplementation((url, _b, _c, { signal }) => url.endsWith('/f0.txt')
        ? new Promise((_r, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('c'), { code: 'UPLOAD_CANCELED' }))))
        : Promise.reject(httpErr(404)))
      await startFolder(2)
      share.begin()
      await vi.advanceTimersByTimeAsync(500)
      handles[0].cancel()
      for (let i = 0; i < 60; i++) { watchCb?.(); await vi.advanceTimersByTimeAsync(5000) }
      expect(share.state.value).toBe('live')
      expect(puts()).toHaveLength(2)
    })

    it('다시 온라인이 되면 이어서 모두 올린다', async () => {
      r2Service.putToPresignedUrl.mockRejectedValue(netErr())
      await startFolder(100)
      await runShare()
      await vi.advanceTimersByTimeAsync(HOUR)
      r2Service.putToPresignedUrl.mockReset().mockResolvedValue(undefined)
      win.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(5000)
      expect(puts()).toHaveLength(100)
    })

    it('한 파일만 계속 실패하면 3번까지만 보낸다', async () => {
      r2Service.putToPresignedUrl.mockImplementation(async (url) => { if (url.endsWith('/f3.txt')) throw netErr() })
      await startFolder(10)
      await runShare()
      for (let i = 0; i < 60; i++) { watchCb?.(); await vi.advanceTimersByTimeAsync(5000) }
      expect(puts().filter(([u]) => u.endsWith('/f3.txt'))).toHaveLength(3)
      expect(puts()).toHaveLength(12)
    })

    async function runShare() {
      await vi.advanceTimersByTimeAsync(0)
      share.begin()
      await vi.advanceTimersByTimeAsync(1000)
      expect(share.state.value).toBe('live')
    }
  })
})
