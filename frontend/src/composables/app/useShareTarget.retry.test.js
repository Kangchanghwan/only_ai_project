import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref } from 'vue'
import { useShareTarget } from './useShareTarget'

const tick = () => new Promise((r) => setTimeout(r, 0))

function setup({ rooms = ['I'], files = [], text = 'hello' } = {}) {
  vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage: (_m, [port]) => port.postMessage({ data: { files, text } }) } } })
  const ctx = {
    roomManager: { roomIds: ref(rooms) },
    shareScope: { scope: ref('ip'), setScope: vi.fn() },
    socket: { disconnect: vi.fn() },
    connectToRoom: vi.fn(async () => { ctx.roomManager.roomIds.value = ['I'] }),
    uploadFiles: vi.fn(async (_f, _s, _l, extra) => { extra.onAttempt(); return true }),
    handleAddText: vi.fn(async () => true)
  }
  useShareTarget(ctx)
  return ctx
}
const opened = async (ctx) => { for (let i = 0; i < 20 && !ctx.isShareConfirmOpen.value; i++) await tick() }

describe('공유받은 내용 지키기', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('첫 연결이 실패했으면 고른 뒤 다시 연결해 한 번만 보낸다', async () => {
    const ctx = setup({ rooms: [] })
    const done = ctx.handleShareTargetData()
    await opened(ctx)
    ctx.handleShareConfirm('ip')
    await done
    expect(ctx.connectToRoom).toHaveBeenCalledTimes(1)
    expect(ctx.handleAddText).toHaveBeenCalledTimes(1)
  })

  it('전송에 실패하면 확인 시트를 다시 띄우고, 성공한 파일은 다시 보내지 않는다', async () => {
    const ctx = setup({ files: [new File(['a'], 'a.txt')] })
    ctx.handleAddText.mockResolvedValueOnce(false)
    const done = ctx.handleShareTargetData()
    await opened(ctx)
    ctx.handleShareConfirm('ip')
    await opened(ctx)
    expect(ctx.shareConfirmSummary.value).toMatchObject({ fileCount: 0, hasText: true, fileNames: [] })
    ctx.handleShareConfirm('ip')
    await done
    expect(ctx.uploadFiles).toHaveBeenCalledTimes(1)
    expect(ctx.handleAddText).toHaveBeenCalledTimes(2)
  })
})
