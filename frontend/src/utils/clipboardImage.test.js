import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fitSize, toPng, writeImageToClipboard } from './clipboardImage'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5])
class FakeClipboardItem { constructor(data) { this.data = data } }

describe('이미지를 PNG로 복사', () => {
  let write
  beforeEach(() => {
    write = vi.fn(async ([item]) => { await item.data['image/png'] })
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true })
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() })
    HTMLCanvasElement.prototype.toBlob = function (cb, type) { cb(new Blob([PNG], { type })) }
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('JPG는 PNG로 바꿔 넣는다', async () => {
    await writeImageToClipboard(async () => new Blob([JPG], { type: 'image/jpeg' }))
    const item = write.mock.calls[0][0][0]
    expect(Object.keys(item.data)).toEqual(['image/png'])
    expect((await item.data['image/png']).type).toBe('image/png')
    expect(createImageBitmap).toHaveBeenCalledTimes(1)
  })

  it('PNG는 다시 그리지 않고, 형식 정보가 틀려도 내용으로 알아본다', async () => {
    const out = await toPng(new Blob([PNG], { type: 'application/octet-stream' }))
    expect(out.type).toBe('image/png')
    expect(out.size).toBe(PNG.length)
    expect(createImageBitmap).not.toHaveBeenCalled()
  })

  it('파일을 다 읽기 전에 write 를 부른다 (사파리는 누른 직후에만 허용)', () => {
    writeImageToClipboard(() => new Promise(() => {}))
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('약속을 못 받는 브라우저면 다 바꾼 뒤 한 번 더 넣는다', async () => {
    write.mockRejectedValueOnce(new TypeError('no promise')).mockResolvedValueOnce()
    await writeImageToClipboard(async () => new Blob([JPG]))
    expect(write.mock.calls[1][0][0].data['image/png']).toBeInstanceOf(Blob)
  })

  it('읽기에 실패하면 그 오류를 던진다', async () => {
    await expect(writeImageToClipboard(async () => { throw new Error('HTTP 404') })).rejects.toThrow('HTTP 404')
  })

  it('너무 큰 사진은 비율을 지켜 줄인다', () => {
    expect(fitSize(4000, 3000, 100e6)).toEqual({ width: 4000, height: 3000 })
    const s = fitSize(8064, 6048, 16 * 1024 * 1024)
    expect(s.width * s.height).toBeLessThanOrEqual(16 * 1024 * 1024)
    expect(s.width / s.height).toBeCloseTo(4 / 3, 2)
    expect(fitSize(40000, 10, 1e9).width).toBeLessThanOrEqual(16384)
  })
})
