import { describe, it, expect, vi } from 'vitest'
import { shareInvite } from './shareInvite'

const mk = (nav) => {
  const notify = { showSuccess: vi.fn(), showError: vi.fn() }
  const track = vi.fn()
  const run = () => shareInvite({ url: 'https://x/#a', text: '안내', scope: 'ip', t: (k) => k, notify, nav, track })
  return { notify, track, run }
}
describe('shareInvite', () => {
  it('navigator.share 성공 → method share 기록', async () => {
    const share = vi.fn().mockResolvedValue()
    const { run, track, notify } = mk({ share, clipboard: { writeText: vi.fn() } })
    expect(await run()).toBe('share')
    expect(share).toHaveBeenCalledWith({ title: 'Clipboard Share', text: '안내', url: 'https://x/#a' })
    expect(track).toHaveBeenCalledWith('invite_share', { method: 'share', scope: 'ip' })
    expect(notify.showSuccess).not.toHaveBeenCalled()
  })
  it('사용자 취소(AbortError)는 조용히 끝 (복사·토스트·기록 없음)', async () => {
    const writeText = vi.fn()
    const { run, track, notify } = mk({ share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })), clipboard: { writeText } })
    expect(await run()).toBe('cancel')
    expect(writeText).not.toHaveBeenCalled()
    expect(track).not.toHaveBeenCalled()
    expect(notify.showSuccess).not.toHaveBeenCalled()
    expect(notify.showError).not.toHaveBeenCalled()
  })
  it('share 미지원 → 클립보드 복사 + 토스트 + method copy', async () => {
    const writeText = vi.fn().mockResolvedValue()
    const { run, track, notify } = mk({ clipboard: { writeText } })
    expect(await run()).toBe('copy')
    expect(writeText).toHaveBeenCalledWith('https://x/#a')
    expect(notify.showSuccess).toHaveBeenCalledWith('invite.linkCopied')
    expect(track).toHaveBeenCalledWith('invite_share', { method: 'copy', scope: 'ip' })
  })
  it('share가 AbortError 외 이유로 실패해도 복사로 넘어간다', async () => {
    const writeText = vi.fn().mockResolvedValue()
    const { run } = mk({ share: vi.fn().mockRejectedValue(new Error('NotAllowed')), clipboard: { writeText } })
    expect(await run()).toBe('copy')
  })
  it('주소가 없으면 아무것도 하지 않는다', async () => {
    expect(await shareInvite({ url: '', text: '', scope: 'ip', t: (k) => k, nav: {} })).toBe('fail')
  })
})
