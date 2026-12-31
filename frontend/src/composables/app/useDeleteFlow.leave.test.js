import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, ref } from 'vue'
import { useDeleteFlow } from './useDeleteFlow'
import { leftDeletes, rememberLeftDeletes } from '../../utils/leftDeletes.js'

let scope
function setup({ texts = [{ id: 'a', roomId: 'prv-1' }, { id: 'b', roomId: 'ip-1' }], remove = async () => ({ deleted: [], forbidden: [] }) } = {}) {
  const sharedTexts = ref(texts)
  const ctx = {
    roomManager: { roomIds: ref(['ip-1']) },
    textShare: { sharedTexts, removeText: vi.fn((id) => { const x = sharedTexts.value.find((y) => y.id === id); sharedTexts.value = sharedTexts.value.filter((y) => y.id !== id); return x }) },
    textQueue: { removeFromServer: vi.fn((...a) => remove(...a)), onListed(fn) { ctx.listed = fn } },
    socket: { publishMessage: vi.fn() },
    publishTargetForRoom: (r) => `to:${r}`,
    itemsStore: { setHiddenTextIds: vi.fn() },
    lockState: { nameFor: () => null },
    notification: { showInfo: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }
  }
  scope = effectScope()
  scope.run(() => useDeleteFlow(ctx))
  return ctx
}
const leave = () => window.dispatchEvent(new Event('pagehide'))

describe('실행 취소를 기다리다 창을 닫은 글 삭제', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers() })
  afterEach(() => { scope?.stop(); vi.useRealTimers() })

  it('창을 닫으면 5초를 기다리지 않고 서버와 다른 기기에서 지운다', async () => {
    const ctx = setup()
    await ctx.handleRemoveText('a')
    expect(ctx.textQueue.removeFromServer).not.toHaveBeenCalled()
    leave()
    expect(ctx.textQueue.removeFromServer).toHaveBeenCalledWith('prv-1', { textIds: ['a'], leaving: true })
    expect(ctx.textShare.removeText).toHaveBeenCalledWith('a')
    // 뒤로 가기로 되살아난 화면에서 한 번 더 지우지 않는다
    vi.advanceTimersByTime(6000)
    expect(ctx.textQueue.removeFromServer).toHaveBeenCalledTimes(1)
  })

  it('실행 취소한 뒤 닫으면 지우지 않는다', async () => {
    const ctx = setup()
    await ctx.handleRemoveText('a')
    ctx.undoPendingDelete()
    leave()
    expect(ctx.textQueue.removeFromServer).not.toHaveBeenCalled()
    expect(leftDeletes()).toEqual([])
  })

  it('닿지 않았으면 다음에 열어 목록을 받은 뒤 마저 지우고, 그동안 화면에 보이지 않는다', async () => {
    rememberLeftDeletes([{ id: 'a', roomId: 'prv-1' }])
    const ctx = setup()
    expect(ctx.itemsStore.setHiddenTextIds).toHaveBeenLastCalledWith(['a'])
    await ctx.listed('ip-1') // 다른 방 목록으로는 처리하지 않는다
    expect(ctx.textQueue.removeFromServer).not.toHaveBeenCalled()
    await ctx.listed('prv-1')
    expect(ctx.textQueue.removeFromServer).toHaveBeenCalledWith('prv-1', { textIds: ['a'] })
    expect(ctx.textShare.removeText).toHaveBeenCalledWith('a')
    expect(leftDeletes()).toEqual([])
    expect(ctx.itemsStore.setHiddenTextIds).toHaveBeenLastCalledWith([])
  })

  it('마저 지우기도 실패하면 기록을 남겨 다음에 다시 한다', async () => {
    rememberLeftDeletes([{ id: 'a', roomId: 'prv-1' }])
    const ctx = setup({ remove: async () => null })
    await ctx.listed('prv-1')
    expect(leftDeletes()).toHaveLength(1)
    expect(ctx.textShare.removeText).not.toHaveBeenCalled()
  })

  it('기록에는 글 내용을 적지 않는다', async () => {
    const ctx = setup({ texts: [{ id: 'a', roomId: 'prv-1', content: '비밀 메모' }] })
    await ctx.handleRemoveText('a')
    leave()
    expect(JSON.stringify({ ...localStorage })).not.toContain('비밀 메모')
  })
})
