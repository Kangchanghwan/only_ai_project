import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, reactive } from 'vue'
import { useTextFlow } from './useTextFlow'
import { useUploadFlow } from './useUploadFlow'
import { retryUpload, cancelUpload } from '../../utils/uploadProgress'

const tick = () => new Promise((r) => setTimeout(r, 0))

function setup({ connects = true, scope = 'ip', lock = null } = {}) {
  let finish
  const roomIds = ref([])
  const state = { lock, connects }
  const notification = Object.fromEntries(['addUpload', 'updateUpload', 'failUpload', 'removeUpload', 'completeUpload', 'showError', 'showInfo', 'showSuccess', 'showAction', 'hideNotification'].map((k) => [k, vi.fn()]))
  const sharedTexts = ref([])
  const ctx = {
    notification,
    roomManager: { roomIds, roomIdForScope: (s) => (roomIds.value.length ? { ip: 'I', global: 'G' }[s] || s.slice(4) : null) },
    shareScope: { scope: ref(scope), getScope: () => ctx.shareScope.scope.value },
    publicGuard: { ensure: vi.fn(async () => true), markConfirmed: vi.fn() },
    lockState: { busy: {}, getLock: () => state.lock },
    privateRooms: { rooms: reactive([]), encryptFor: vi.fn(async () => 'ENC'), lockFor: () => ({ salt: 'p' }) },
    textQueue: { supported: ref(true), sealForScope: vi.fn(async (l) => ({ lock: { salt: l.salt }, enc: 'SEALED', deleteKey: 'k' })) },
    textShare: { sharedTexts, addText: (content, roomId) => { const x = { id: 't' + sharedTexts.value.length, content, roomId, timestamp: 1 }; sharedTexts.value.push(x); return x }, removeText: vi.fn() },
    socket: { getSelfSender: () => null, publishWithAck: vi.fn(async () => ({ success: true })) },
    nextTime: { markSuccess: vi.fn() },
    fileManager: { roomSize: () => 0, uploadFiles: vi.fn(async (_r, files, o) => { for (const f of files) o.onQueue(f, { cancel: vi.fn() }); return { successCount: 0 } }) },
    publishTargetForScope: (s) => s,
    connectToRoom: vi.fn(() => new Promise((resolve) => { finish = () => { if (state.connects) roomIds.value = ['G', 'I']; resolve() } }))
  }
  ctx.lockState.rememberDeleteKey = vi.fn()
  useTextFlow(ctx)
  useUploadFlow(ctx)
  return { ctx, notification, state, finish: async () => { finish(); await tick() } }
}
const file = (name = 'a.txt') => new File(['a'], name)

describe('연결되기 전에 보낸 글', () => {
  it('보내는 중을 보이고, 연결되면 한 번만 보낸다', async () => {
    const s = setup()
    const done = vi.fn()
    s.ctx.handleShareText({ content: '안녕', done })
    await tick()
    expect(s.notification.showInfo).toHaveBeenCalledTimes(1)
    expect(s.ctx.socket.publishWithAck).not.toHaveBeenCalled()
    expect(done).not.toHaveBeenCalled()
    await s.finish()
    expect(s.ctx.socket.publishWithAck).toHaveBeenCalledTimes(1)
    expect(s.ctx.socket.publishWithAck.mock.calls[0]).toMatchObject([{ content: '안녕', roomId: 'I' }, 'ip'])
    expect(done).toHaveBeenCalledWith(true)
  })

  it('기다리는 사이 탭을 옮겨도 누른 순간의 방으로만 간다', async () => {
    const s = setup()
    s.ctx.handleShareText({ content: 'x' })
    await tick()
    s.ctx.shareScope.scope.value = 'global'
    await s.finish()
    expect(s.ctx.socket.publishWithAck.mock.calls[0][1]).toBe('ip')
  })

  it('누른 뒤 잠금을 꺼도 잠가서 보낸다 (평문 금지)', async () => {
    const s = setup({ lock: { salt: 's1' } })
    s.ctx.handleShareText({ content: '비밀' })
    await tick()
    s.state.lock = null
    await s.finish()
    const msg = s.ctx.socket.publishWithAck.mock.calls[0][0]
    expect(msg.locked).toBe(true)
    expect(msg.content).toBeUndefined()
  })

  it('끝내 연결하지 못하면 글을 지키고 다시 시도로 한 번만, 같은 방·같은 잠금으로 보낸다', async () => {
    const s = setup({ connects: false, lock: { salt: 's1' } })
    const done = vi.fn()
    s.ctx.handleShareText({ content: '비밀', done })
    await tick()
    await s.finish()
    expect(done).toHaveBeenLastCalledWith(false)
    const retry = s.notification.showAction.mock.calls[0][2]
    s.state.connects = true
    s.state.lock = null
    s.ctx.shareScope.scope.value = 'global'
    retry()
    const again = vi.fn()
    s.ctx.handleShareText({ content: '비밀', done: again }) // 보내기 버튼까지 함께 누른 경우
    await tick()
    await s.finish()
    expect(s.ctx.socket.publishWithAck).toHaveBeenCalledTimes(1)
    expect(s.ctx.socket.publishWithAck.mock.calls[0]).toMatchObject([{ locked: true, roomId: 'I' }, 'ip'])
    expect(done).toHaveBeenLastCalledWith(true)
    expect(again).toHaveBeenCalledWith(true)
  })

  it('전체 공유는 기다리기 전에 확인부터 받고, 취소하면 보내지 않는다', async () => {
    const s = setup({ scope: 'global' })
    s.ctx.publicGuard.ensure.mockResolvedValueOnce(false)
    await s.ctx.handleShareText({ content: 'x' })
    expect(s.ctx.connectToRoom).not.toHaveBeenCalled()
  })

  it('비공개 방은 다시 들어간 뒤에 보낸다', async () => {
    const s = setup({ scope: 'prv:prv-1' })
    s.ctx.privateRooms.rooms.push({ roomId: 'prv-1', status: 'connecting' })
    s.ctx.handleShareText({ content: 'x' })
    await tick()
    await s.finish()
    expect(s.ctx.socket.publishWithAck).not.toHaveBeenCalled()
    s.ctx.privateRooms.rooms[0].status = 'online'
    await tick()
    expect(s.ctx.socket.publishWithAck).toHaveBeenCalledTimes(1)
  })

  it('연결된 뒤에는 보내는 중 안내 없이 바로 보낸다', async () => {
    const s = setup()
    s.ctx.roomManager.roomIds.value = ['G', 'I']
    await s.ctx.handleShareText({ content: 'x' })
    expect(s.notification.showInfo).not.toHaveBeenCalled()
    expect(s.ctx.connectToRoom).not.toHaveBeenCalled()
    expect(s.ctx.socket.publishWithAck).toHaveBeenCalledTimes(1)
  })
})

describe('연결되기 전에 고른 파일', () => {
  it('카드를 바로 보이고, 연결되면 같은 카드로 올린다', async () => {
    const s = setup()
    s.ctx.handleUploadFiles([file()])
    await tick()
    expect(s.notification.addUpload).toHaveBeenCalledTimes(1)
    expect(s.ctx.fileManager.uploadFiles).not.toHaveBeenCalled()
    await s.finish()
    expect(s.ctx.fileManager.uploadFiles).toHaveBeenCalledTimes(1)
    expect(s.notification.addUpload).toHaveBeenCalledTimes(1)
  })

  it('기다리는 동안 취소한 파일은 올리지 않는다', async () => {
    const s = setup()
    s.ctx.handleUploadFiles([file('a'), file('b')])
    await tick()
    cancelUpload(s.notification.addUpload.mock.calls[0][0])
    await s.finish()
    expect(s.ctx.fileManager.uploadFiles.mock.calls[0][1].map((f) => f.name)).toEqual(['b'])
  })

  it('연결하지 못하면 실패 카드로 남기고, 다시 시도하면 누른 순간의 잠금으로 올린다', async () => {
    const s = setup({ connects: false, lock: { salt: 's1' } })
    s.ctx.handleUploadFiles([file()])
    await tick()
    await s.finish()
    const [id, , opts] = s.notification.failUpload.mock.calls[0]
    expect(opts).toEqual({ retryable: true })
    s.state.connects = true
    s.state.lock = null
    const retrying = retryUpload(id)
    await tick()
    await s.finish()
    await retrying
    expect(s.notification.removeUpload).toHaveBeenCalledWith(id)
    expect(s.ctx.fileManager.uploadFiles.mock.calls[0][2].lock).toEqual({ salt: 's1' })
  })

  it('기다린 뒤 용량이 넘치면 카드를 치우고 안내한다', async () => {
    const s = setup()
    s.ctx.fileManager.roomSize = () => 1e15
    s.ctx.handleUploadFiles([file()])
    await tick()
    await s.finish()
    expect(s.notification.removeUpload).toHaveBeenCalledWith(s.notification.addUpload.mock.calls[0][0])
    expect(s.notification.showError).toHaveBeenCalled()
  })
})
