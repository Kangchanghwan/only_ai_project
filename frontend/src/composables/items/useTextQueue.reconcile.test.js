import { describe, it, expect, vi } from 'vitest'
import { useTextShare } from './useTextShare'
import { useTextQueue } from './useTextQueue'

function setup(list) {
  const textShare = useTextShare()
  const queue = useTextQueue({ textShare, privateRooms: { has: () => false }, lockState: { keyFor: () => null }, t: (k) => k, service: { list } })
  textShare.sharedTexts.value = [
    { id: 'gone', roomId: 'I', content: 'a', expiresAt: Date.now() + 1000 },
    { id: 'big', roomId: 'I', content: 'b', notStored: 'TOO_LARGE' },
    { id: 'relay', roomId: 'I', content: 'c' }
  ]
  return { textShare, queue }
}
const ids = (s) => s.sharedTexts.value.map((x) => x.id)

describe('재연결 때 텍스트 합치기', () => {
  it('보관됐던 글이 목록에 없으면 빼고, 보관 안 한 글은 남긴다', async () => {
    const { textShare, queue } = setup(vi.fn(async () => [{ textId: 'new', content: 'n', expiresAt: Date.now() + 1000 }]))
    await queue.loadRooms(['I'], { reconcile: true })
    expect(ids(textShare)).toEqual(['big', 'relay', 'new'])
  })
  it('목록 조회가 실패하면 아무것도 지우지 않는다', async () => {
    const { textShare, queue } = setup(vi.fn(async () => { throw new Error('x') }))
    await queue.loadRooms(['I'], { reconcile: true })
    expect(ids(textShare)).toEqual(['gone', 'big', 'relay'])
  })
})
