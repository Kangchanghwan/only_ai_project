import { describe, it, expect, vi } from 'vitest'
import { useUploadFlow } from './useUploadFlow'
import { retryUpload } from '../../utils/uploadProgress'

function setup() {
  let lock = { salt: 's1' }
  let room = 'I'
  const engine = vi.fn(async (_r, files, o) => { o.onError(files[0], new Error('net')); return { successCount: 0 } })
  const notification = { addUpload: vi.fn(), updateUpload: vi.fn(), failUpload: vi.fn(), removeUpload: vi.fn(), completeUpload: vi.fn(), showError: vi.fn(), showInfo: vi.fn(), showSuccess: vi.fn() }
  const ctx = {
    notification,
    roomManager: { roomIds: { value: ['I'] }, roomIdForScope: () => room },
    shareScope: { getScope: () => 'ip' },
    publicGuard: { ensure: async () => true, markConfirmed: vi.fn() },
    lockState: { busy: {}, getLock: () => lock },
    fileManager: { roomSize: () => 0, uploadFiles: engine },
    publishTargetForScope: () => 'ip'
  }
  useUploadFlow(ctx)
  const fail = async () => {
    await ctx.uploadFiles([new File(['a'], 'a.txt')], 'ip')
    return notification.failUpload.mock.calls.at(-1)[0]
  }
  return { engine, notification, fail, setLock: (v) => { lock = v }, setRoom: (v) => { room = v } }
}

describe('업로드 다시 시도', () => {
  it('같은 방·같은 잠금으로 같은 파일을 다시 올린다', async () => {
    const s = setup()
    await retryUpload(await s.fail())
    expect(s.engine).toHaveBeenCalledTimes(2)
    expect(s.engine.mock.calls[1][2].lock).toEqual({ salt: 's1' })
    expect(s.engine.mock.calls[1][1][0]).toBe(s.engine.mock.calls[0][1][0])
  })
  it('잠금이 풀렸으면 평문으로 올리지 않고 안내만 한다', async () => {
    const s = setup()
    const id = await s.fail()
    s.setLock(null)
    await retryUpload(id)
    expect(s.engine).toHaveBeenCalledTimes(1)
    expect(s.notification.showError).toHaveBeenLastCalledWith(expect.any(String))
    expect(s.notification.removeUpload).not.toHaveBeenCalled()
  })
  it('방이 바뀌었으면 다른 방에 올리지 않는다', async () => {
    const s = setup()
    const id = await s.fail()
    s.setRoom('OTHER')
    await retryUpload(id)
    expect(s.engine).toHaveBeenCalledTimes(1)
  })
})
