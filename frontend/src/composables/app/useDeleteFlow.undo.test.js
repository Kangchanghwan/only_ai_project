import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { useDeleteFlow } from './useDeleteFlow'

describe('텍스트 여러 개 삭제 실행 취소', () => {
  it('고른 텍스트 전부를 한 번에 숨기고 한 번의 실행 취소로 살린다', async () => {
    const hidden = vi.fn()
    const ctx = {
      roomManager: { roomIds: ref(['I']) },
      textShare: { sharedTexts: ref([{ id: 'a', roomId: 'I' }, { id: 'b', roomId: 'I' }]), removeText: vi.fn() },
      textQueue: { removeFromServer: vi.fn() },
      itemsStore: { setHiddenTextIds: hidden },
      lockState: { nameFor: () => null },
      notification: { showInfo: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() }
    }
    useDeleteFlow(ctx)
    const done = ctx.handleDeleteSelected([], ['a', 'b'])
    ctx.answerConfirm(true)
    await done
    expect(hidden).toHaveBeenLastCalledWith(['a', 'b'])
    ctx.undoPendingDelete()
    expect(hidden).toHaveBeenLastCalledWith([])
    expect(ctx.textQueue.removeFromServer).not.toHaveBeenCalled()
  })
})
