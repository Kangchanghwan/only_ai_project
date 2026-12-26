import { describe, it, expect, vi } from 'vitest'
import { createLocalEditHooks, localEditFile } from './editRoom'

function make({ uploadResult = true, incoming = [], locked = false } = {}) {
  let list = [{ roomId: 'r', name: 'old.docx' }]
  const upload = vi.fn(async () => { if (uploadResult) list = [...incoming, ...list]; return uploadResult })
  const room = { maxBytes: 1, getBytes: vi.fn(async () => ({ name: 'room', bytes: new ArrayBuffer(1) })), replace: vi.fn(), saveAs: vi.fn() }
  const hooks = createLocalEditHooks(room, { lockState: { nameFor: () => (locked ? '보고서.docx' : '') }, files: () => list, upload, shareText: vi.fn(async () => true) })
  return { hooks, upload, room }
}

describe('이 기기의 파일 훅', () => {
  it('읽기는 메모리에서만 하고 올리지 않는다', async () => {
    const { hooks, upload, room } = make()
    const f = localEditFile(new File(['abc'], '보고서.docx'))
    const got = await hooks.getBytes(f)
    expect(got.name).toBe('보고서.docx')
    expect(got.bytes.byteLength).toBe(3)
    expect(upload).not.toHaveBeenCalled()
    expect(room.getBytes).not.toHaveBeenCalled()
  })
  it('올린 뒤에는 방의 그 파일을 돌려준다 (번호가 붙은 이름도)', async () => {
    const mine = { roomId: 'r', name: '보고서_2.docx' }
    const { hooks } = make({ incoming: [mine] })
    expect(await hooks.share(new File(['a'], '보고서.docx'))).toEqual({ ok: true, next: mine })
  })
  it('잠긴 방에서는 원래 이름으로 찾는다', async () => {
    const mine = { roomId: 'r', name: 'x9f', locked: true }
    const { hooks } = make({ incoming: [mine], locked: true })
    expect((await hooks.share(new File(['a'], '보고서.docx'))).next).toBe(mine)
  })
  it('그 사이 들어온 다른 사람 파일은 절대 "지금 파일"로 삼지 않는다', async () => {
    const { hooks } = make({ incoming: [{ roomId: 'r', name: '남의파일.docx' }] })
    expect(await hooks.share(new File(['a'], '보고서.docx'))).toEqual({ ok: true, next: null })
  })
  it('전체 공유 확인 취소는 실패와 구분한다', async () => {
    expect(await make({ uploadResult: null }).hooks.share(new File(['a'], 'a.docx'))).toEqual({ ok: false, cancelled: true })
    expect(await make({ uploadResult: false }).hooks.share(new File(['a'], 'a.docx'))).toEqual({ ok: false })
  })
})
