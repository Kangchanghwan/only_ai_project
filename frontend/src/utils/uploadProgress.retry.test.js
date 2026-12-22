import { describe, it, expect, vi } from 'vitest'
import { createUploadProgress, retryUpload } from './uploadProgress'

const fake = () => ({ addUpload: vi.fn(), updateUpload: vi.fn(), failUpload: vi.fn(), removeUpload: vi.fn(), completeUpload: vi.fn(), showError: vi.fn(), showInfo: vi.fn() })

describe('업로드 실패 카드', () => {
  it('남아 있고, 다시 시도가 시작되면 옛 카드를 지운다', async () => {
    vi.useFakeTimers()
    const n = fake()
    const p = createUploadProgress(n)
    const file = new File(['a'], 'a.txt')
    const retry = vi.fn(async (dismiss) => dismiss())
    p.fail(file, new Error('net'), retry)
    vi.advanceTimersByTime(60000)
    expect(n.removeUpload).not.toHaveBeenCalled()
    const [id, , opts] = n.failUpload.mock.calls[0]
    expect(opts).toEqual({ retryable: true })
    await retryUpload(id)
    expect(retry).toHaveBeenCalledTimes(1)
    expect(n.removeUpload).toHaveBeenCalledWith(id)
    vi.useRealTimers()
  })
  it('빈 파일·용량 초과는 다시 시도가 없다', () => {
    const n = fake()
    const p = createUploadProgress(n)
    const file = new File([], 'e.txt')
    p.queue(file, { cancel: () => true })
    p.fail(file, Object.assign(new Error('empty'), { code: 'FILE_EMPTY' }), vi.fn())
    expect(n.failUpload.mock.calls[0][2]).toEqual({ retryable: false })
  })
})
