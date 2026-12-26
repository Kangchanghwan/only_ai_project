import { describe, it, expect, vi, beforeEach } from 'vitest'
import { canSavePhotos, savePhotos, PHOTO_MAX_COUNT, PHOTO_MAX_BYTES } from './photoSaver'

const photos = (n, size = 1000) => Array.from({ length: n }, (_, i) => ({ name: `p${i}.jpg`, size, roomId: 'r' }))
const PHONE = { phone: true, ios: false }

describe('휴대폰 사진 여러 장 저장', () => {
  let notification
  beforeEach(() => {
    notification = Object.fromEntries(['addUpload', 'updateUpload', 'completeUpload', 'failUpload', 'removeUpload', 'showSuccess', 'showInfo', 'showError', 'showAction', 'clearAction', 'hideNotification'].map((k) => [k, vi.fn()]))
  })

  it('휴대폰에서 사진·영상만 골랐고 한도 안일 때만 쓴다', () => {
    expect(canSavePhotos(photos(10), PHONE)).toBe(true)
    expect(canSavePhotos([...photos(1), { name: 'v.mp4', size: 1 }, { name: 'h.heic', size: 1 }], PHONE)).toBe(true)
    expect(canSavePhotos(photos(10), { phone: false, ios: false })).toBe(false)
    expect(canSavePhotos(photos(1), PHONE)).toBe(false)
    expect(canSavePhotos(photos(PHOTO_MAX_COUNT + 1), PHONE)).toBe(false)
    expect(canSavePhotos(photos(2, PHOTO_MAX_BYTES), PHONE)).toBe(false)
    expect(canSavePhotos([...photos(2), { name: 'a.pdf', size: 1 }], PHONE)).toBe(false)
    expect(canSavePhotos([...photos(2), { name: 'a.jpg' }], PHONE)).toBe(false)
    // 잠긴 파일은 풀어낸 원래 이름으로 판단한다
    expect(canSavePhotos([{ name: 'id1', zipName: 'a.jpg', size: 1 }, { name: 'id2', zipName: 'b.png', size: 1 }], PHONE)).toBe(true)
  })

  it('안드로이드: 10장을 한 장씩 모두 저장한다', async () => {
    const save = vi.fn()
    const onSaved = vi.fn()
    await savePhotos(photos(10), { notification, onSaved, ios: false, read: async (f) => new File(['x'], f.name), save, gapMs: 0 })
    expect(save.mock.calls.map((c) => c[1])).toEqual(photos(10).map((f) => f.name))
    expect(onSaved.mock.calls[0][0]).toHaveLength(10)
    // 브라우저가 실제로 저장했는지는 알 수 없으므로 "저장했어요"라고 하지 않는다
    expect(notification.showSuccess).not.toHaveBeenCalled()
    expect(notification.showInfo.mock.calls[0][0]).toContain('시작했어요')
    expect(notification.showError).not.toHaveBeenCalled()
  })

  it('몇 장이 실패하면 나머지는 저장하고 실패한 수를 알린다', async () => {
    const save = vi.fn()
    const onSaved = vi.fn()
    await savePhotos(photos(3), { notification, onSaved, ios: false, read: async (f) => { if (f.name === 'p1.jpg') throw new Error('404'); return new File(['x'], f.name) }, save, gapMs: 0 })
    expect(save).toHaveBeenCalledTimes(2)
    expect(onSaved.mock.calls[0][0].map((f) => f.name)).toEqual(['p0.jpg', 'p2.jpg'])
    expect(notification.showError).toHaveBeenCalledTimes(1)
    expect(notification.showSuccess).not.toHaveBeenCalled()
  })

  it('아이폰: 공유 시트 한 번에 모두 넘긴다', async () => {
    const share = vi.fn(async () => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    Object.defineProperty(navigator, 'userActivation', { value: { isActive: true }, configurable: true })
    const save = vi.fn()
    const onSaved = vi.fn()
    await savePhotos(photos(4), { notification, onSaved, ios: true, read: async (f) => new File(['x'], f.name), save, gapMs: 0 })
    expect(save).not.toHaveBeenCalled()
    expect(share.mock.calls[0][0].files).toHaveLength(4)
    expect(notification.showSuccess).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})
