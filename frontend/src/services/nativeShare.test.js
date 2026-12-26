import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('./roomFile.js', () => ({ readRoomFile: vi.fn(async (f) => new File(['data'], f.name, { type: 'image/jpeg' })) }))
import { canShareAsFile, shareRoomFile, SHARE_MAX_BYTES } from './nativeShare'
import { readRoomFile } from './roomFile.js'

const ANDROID = { userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/140', share: () => {}, canShare: () => true }
const IPHONE = { ...ANDROID, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' }

describe('파일 그대로 공유', () => {
  let notification
  const setNav = (over) => {
    for (const [k, value] of Object.entries(over)) Object.defineProperty(navigator, k, { value, configurable: true })
  }
  beforeEach(() => {
    notification = { showInfo: vi.fn(), showError: vi.fn(), showAction: vi.fn(), clearAction: vi.fn(), hideNotification: vi.fn() }
    readRoomFile.mockClear()
    setNav({ share: vi.fn(async () => {}), canShare: () => true, userActivation: { isActive: true } })
  })

  it('사진·PDF는 파일로, hwp·zip·50MB 초과는 링크로 보낸다', () => {
    expect(canShareAsFile('a.jpg', 1000, ANDROID)).toBe(true)
    expect(canShareAsFile('a.PDF', 1000, ANDROID)).toBe(true)
    expect(canShareAsFile('a.hwp', 1000, ANDROID)).toBe(false)
    expect(canShareAsFile('a.zip', 1000, ANDROID)).toBe(false)
    expect(canShareAsFile('a.jpg', SHARE_MAX_BYTES + 1, ANDROID)).toBe(false)
    expect(canShareAsFile('a.jpg', undefined, ANDROID)).toBe(false)
    expect(canShareAsFile('a.hwp', 1000, IPHONE)).toBe(true)
    expect(canShareAsFile('a.jpg', 1000, { userAgent: '', share: () => {} })).toBe(false)
  })

  it('공유 시트에 링크가 아니라 파일이 들어간다', async () => {
    const onShared = vi.fn()
    expect(await shareRoomFile({ name: 'a.jpg' }, { notification, onShared })).toBe('shared')
    const arg = navigator.share.mock.calls[0][0]
    expect(arg.url).toBeUndefined()
    expect(arg.files[0].name).toBe('a.jpg')
    expect(onShared).toHaveBeenCalledTimes(1)
  })

  it('읽는 데 오래 걸려 누른 효력이 사라졌으면 한 번 더 누를 버튼을 띄운다', async () => {
    setNav({ userActivation: { isActive: false } })
    expect(await shareRoomFile({ name: 'a.jpg' }, { notification })).toBe('waiting')
    expect(navigator.share).not.toHaveBeenCalled()
    await notification.showAction.mock.calls[0][2]()
    expect(navigator.share).toHaveBeenCalledTimes(1)
  })

  it('취소는 오류로 보이지 않고, 읽기 실패는 알린다', async () => {
    navigator.share.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'AbortError' }))
    expect(await shareRoomFile({ name: 'a.jpg' }, { notification })).toBe('cancelled')
    expect(notification.showError).not.toHaveBeenCalled()
    readRoomFile.mockRejectedValueOnce(new Error('404'))
    expect(await shareRoomFile({ name: 'a.jpg' }, { notification })).toBe('failed')
    expect(notification.showError).toHaveBeenCalledTimes(1)
  })
})
