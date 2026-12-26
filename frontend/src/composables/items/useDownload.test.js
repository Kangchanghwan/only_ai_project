import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useDownload } from './useDownload'
import { r2Service } from '../../services/r2Service'

vi.mock('../../services/r2Service', () => ({
  r2Service: {
    getDownloadUrl: vi.fn(),
    getDownloadUrls: vi.fn()
  }
}))

describe('useDownload', () => {
  let download
  let mockLink
  let originalCreateElement

  beforeEach(() => {
    download = useDownload()

    // Mock document.createElement for <a> tag
    originalCreateElement = document.createElement
    mockLink = {
      href: '',
      download: '',
      click: vi.fn(),
      style: {}
    }

    document.createElement = vi.fn((tagName) => {
      if (tagName === 'a') {
        return mockLink
      }
      return originalCreateElement.call(document, tagName)
    })

    document.body.appendChild = vi.fn()
    document.body.removeChild = vi.fn()

    // Mock fetch
    global.fetch = vi.fn()

    // Mock URL.createObjectURL
    global.URL.createObjectURL = vi.fn(() => 'blob:mock-url')
    global.URL.revokeObjectURL = vi.fn()

    // presigned URL 발급 mock 초기화 (기본: 실패 → Blob 폴백 경로)
    r2Service.getDownloadUrl.mockReset()
    r2Service.getDownloadUrls.mockReset()
    r2Service.getDownloadUrl.mockRejectedValue(new Error('no backend'))
    r2Service.getDownloadUrls.mockRejectedValue(new Error('no backend'))
  })

  afterEach(() => {
    document.createElement = originalCreateElement
    vi.restoreAllMocks()
  })

  describe('개별 파일 다운로드', () => {
    it('파일을 다운로드할 수 있어야 한다', async () => {
      const file = {
        name: 'test.png',
        url: 'https://example.com/test.png'
      }

      // fetch mock 설정
      global.fetch.mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }))
      })

      await download.downloadFile(file)

      expect(global.fetch).toHaveBeenCalledWith(file.url)
      expect(mockLink.download).toBe(file.name)
      expect(mockLink.click).toHaveBeenCalled()
      expect(global.URL.createObjectURL).toHaveBeenCalled()
    })

    it('다운로드 실패시 에러를 반환해야 한다', async () => {
      const file = {
        name: 'test.png',
        url: 'invalid-url'
      }

      // fetch가 실패하도록 설정
      global.fetch.mockRejectedValue(new Error('Network error'))

      const result = await download.downloadFile(file)

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
    })
  })

  describe('클립보드에 파일 저장', () => {
    it('선택한 파일들을 클립보드에 저장할 수 있어야 한다', async () => {
      const files = [
        { name: 'test1.png', url: 'https://example.com/test1.png' }
      ]

      const mockBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' })
      global.fetch.mockResolvedValue({
        blob: () => Promise.resolve(mockBlob)
      })

      // Mock clipboard API
      Object.defineProperty(global.navigator, 'clipboard', {
        value: {
          write: vi.fn().mockResolvedValue(undefined)
        },
        writable: true,
        configurable: true
      })

      const result = await download.copyFilesToClipboard(files)

      expect(result.success).toBe(true)
      expect(global.fetch).toHaveBeenCalledWith(files[0].url)
      expect(navigator.clipboard.write).toHaveBeenCalled()
    })

    it('여러 파일을 선택해도 첫 번째 파일만 클립보드에 저장되어야 한다', async () => {
      const files = [
        { name: 'test1.png', url: 'https://example.com/test1.png' },
        { name: 'test2.jpg', url: 'https://example.com/test2.jpg' }
      ]

      const mockBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' })
      global.fetch.mockResolvedValue({
        blob: () => Promise.resolve(mockBlob)
      })

      Object.defineProperty(global.navigator, 'clipboard', {
        value: {
          write: vi.fn().mockResolvedValue(undefined)
        },
        writable: true,
        configurable: true
      })

      const result = await download.copyFilesToClipboard(files)

      expect(result.success).toBe(true)
      expect(result.copiedCount).toBe(1)
      expect(result.totalCount).toBe(2)
      // 첫 번째 파일만 fetch되어야 함
      expect(global.fetch).toHaveBeenCalledTimes(1)
      expect(global.fetch).toHaveBeenCalledWith(files[0].url)
    })

    it('클립보드 저장 실패시 에러를 반환해야 한다', async () => {
      const files = [
        { name: 'test1.png', url: 'https://example.com/test1.png' }
      ]

      global.fetch.mockRejectedValue(new Error('Network error'))

      const result = await download.copyFilesToClipboard(files)

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
    })

    it('빈 파일 배열로 클립보드 저장 시도시 에러를 반환해야 한다', async () => {
      const result = await download.copyFilesToClipboard([])

      expect(result.success).toBe(false)
      expect(result.error.message).toContain('파일')
    })
  })

  describe('네이티브 다운로드 (presigned URL)', () => {
    it('roomId가 있는 파일은 presigned URL로 <a> 클릭만 하고 파일 본문을 fetch하지 않는다', async () => {
      const file = { name: '사진.png', url: 'https://store/room-x/사진.png', roomId: 'room-x' }
      r2Service.getDownloadUrl.mockResolvedValue('https://r2/get/signed?response-content-disposition=attachment')

      const result = await download.downloadFile(file)

      expect(result.success).toBe(true)
      expect(r2Service.getDownloadUrl).toHaveBeenCalledWith('room-x', '사진.png')
      expect(mockLink.href).toBe('https://r2/get/signed?response-content-disposition=attachment')
      expect(mockLink.download).toBe('사진.png')
      expect(mockLink.click).toHaveBeenCalledTimes(1)
      expect(global.fetch).not.toHaveBeenCalled()
      expect(global.URL.createObjectURL).not.toHaveBeenCalled()
    })

    it('presigned URL 발급에 실패하면 기존 Blob 방식으로 폴백한다', async () => {
      const file = { name: 'test.png', url: 'https://example.com/test.png', roomId: 'room-x' }
      r2Service.getDownloadUrl.mockRejectedValue(new Error('404'))
      global.fetch.mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }))
      })

      const result = await download.downloadFile(file)

      expect(result.success).toBe(true)
      expect(global.fetch).toHaveBeenCalledWith(file.url)
      expect(mockLink.href).toBe('blob:mock-url')
      expect(mockLink.click).toHaveBeenCalledTimes(1)
    })

  })

  describe('presigned 우선 / store 최후 폴백 (#3)', () => {
    const file = { name: 'a.zip', url: 'https://store.example/r/a.zip', roomId: 'r' }

    it('첫 presigned 발급이 실패해도 재시도에 성공하면 store를 호출하지 않는다', async () => {
      r2Service.getDownloadUrl
        .mockReset()
        .mockRejectedValueOnce(new Error('temp'))
        .mockResolvedValueOnce('https://presigned.example/a.zip')

      const result = await download.downloadFile(file)

      expect(result.success).toBe(true)
      expect(r2Service.getDownloadUrl).toHaveBeenCalledTimes(2)
      expect(global.fetch).not.toHaveBeenCalled()
      expect(mockLink.href).toBe('https://presigned.example/a.zip')
    })

    it('재시도까지 실패하면 최후 수단으로만 store를 fetch한다', async () => {
      global.fetch.mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['x'])) })

      const result = await download.downloadFile(file)

      expect(result.success).toBe(true)
      expect(r2Service.getDownloadUrl).toHaveBeenCalledTimes(2)
      expect(global.fetch).toHaveBeenCalledWith(file.url)
    })

  })

  describe('R2 직접 접속 불가 세션', () => {
    it('presigned 발급 없이 공개 store(Blob) 경로로 받는다', async () => {
      const { markR2DirectBlocked, resetR2DirectBlocked } = await import('../../utils/r2Reachability.js')
      markR2DirectBlocked()
      global.URL.createObjectURL = vi.fn(() => 'blob:x')
      global.fetch = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['a']) })
      const res = await download.downloadFile({ name: 'a.png', url: 'https://store.test/r/a.png', roomId: 'r', size: 1 })
      expect(res.success).toBe(true)
      expect(r2Service.getDownloadUrl).not.toHaveBeenCalled()
      expect(global.fetch).toHaveBeenCalledWith('https://store.test/r/a.png')
      resetR2DirectBlocked()
    })
  })

  describe('R2 직접 접속이 막힌 망 (이동 전 확인)', () => {
    it('presigned R2 주소로 이동하기 전에 확인하고, 막혔으면 <a> 이동 대신 store(Blob)로 받는다', async () => {
      const { resetR2DirectBlocked, isR2DirectBlocked } = await import('../../utils/r2Reachability.js')
      resetR2DirectBlocked()
      const presigned = 'https://bucket.acc.r2.cloudflarestorage.com/room-x/a.apk?X-Amz-Signature=1'
      r2Service.getDownloadUrl.mockResolvedValue(presigned)
      global.fetch = vi.fn((url) => url === presigned
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve({ ok: true, blob: async () => new Blob(['apk']) }))

      const res = await download.downloadFile({ name: 'a.apk', url: 'https://store.test/room-x/a.apk', roomId: 'room-x', size: 3 })

      expect(res.success).toBe(true)
      expect(isR2DirectBlocked()).toBe(true)
      expect(global.fetch).toHaveBeenCalledWith('https://store.test/room-x/a.apk')
      expect(mockLink.href).toBe('blob:mock-url')
      resetR2DirectBlocked()
    })

    it('R2에 닿으면 확인 요청 1번 뒤 presigned로 <a> 다운로드 (본문은 받지 않음)', async () => {
      const { resetR2DirectBlocked } = await import('../../utils/r2Reachability.js')
      resetR2DirectBlocked()
      const presigned = 'https://bucket.acc.r2.cloudflarestorage.com/room-x/b.apk?X-Amz-Signature=1'
      r2Service.getDownloadUrl.mockResolvedValue(presigned)
      global.fetch = vi.fn().mockResolvedValue({ type: 'opaque' })

      const res = await download.downloadFile({ name: 'b.apk', url: 'https://store.test/room-x/b.apk', roomId: 'room-x' })

      expect(res.success).toBe(true)
      expect(global.fetch).toHaveBeenCalledTimes(1)
      expect(global.fetch.mock.calls[0][1].mode).toBe('no-cors')
      expect(mockLink.href).toBe(presigned)
      expect(global.URL.createObjectURL).not.toHaveBeenCalled()
      resetR2DirectBlocked()
    })
  })
})
