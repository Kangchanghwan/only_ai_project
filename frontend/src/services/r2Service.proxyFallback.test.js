import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { r2Service } from './r2Service.js'
import { resetR2DirectBlocked, isR2DirectBlocked, markR2DirectBlocked } from '../utils/r2Reachability.js'

const makeFile = (size = 5 * 1024 * 1024) => new File([new Uint8Array(size)], 'a.bin', { type: 'application/octet-stream' })

describe('R2 직접 접속 차단망 프록시 폴백', () => {
  beforeEach(() => resetR2DirectBlocked())
  afterEach(() => { vi.restoreAllMocks(); resetR2DirectBlocked() })

  it('proxyPartUrls: 우리 도메인 파트 URL을 서버 호출 없이 만든다 (일반/잠금 경로)', () => {
    const { urls } = r2Service.proxyPartUrls('/api/r2/multipart/part', 'room-a', { uploadId: 'U', key: 'room-a/f.bin', size: 99, partNumbers: [1, 2] })
    expect(urls).toHaveLength(2)
    const u = new URL(urls[1].url)
    expect(u.pathname).toBe('/api/r2/multipart/part')
    expect(Object.fromEntries(u.searchParams)).toEqual({ roomId: 'room-a', uploadId: 'U', key: 'room-a/f.bin', partNumber: '2', size: '99' })
  })

  it('단일 PUT이 네트워크 오류면 플래그를 켜고 프록시로 자동 재시도한다', async () => {
    vi.spyOn(r2Service, 'fetchWithRoomAuth').mockResolvedValue({ ok: true, json: async () => ({ uploadUrl: 'https://x.r2.cloudflarestorage.com/u', fileUrl: 'u', fileName: 'a.bin' }) })
    vi.spyOn(r2Service, 'putToPresignedUrl').mockRejectedValue(Object.assign(new Error('net'), { code: 'NETWORK' }))
    const proxy = vi.spyOn(r2Service, 'uploadViaProxy').mockResolvedValue({ success: true, fileName: 'p.bin' })
    const res = await r2Service.uploadWithPresignedUrl('room-a', makeFile())
    expect(proxy).toHaveBeenCalledTimes(1)
    expect(res.fileName).toBe('p.bin')
    expect(isR2DirectBlocked()).toBe(true)
  })

  it('HTTP 오류(403 등)는 프록시로 우회하지 않고 그대로 던진다', async () => {
    vi.spyOn(r2Service, 'fetchWithRoomAuth').mockResolvedValue({ ok: true, json: async () => ({ uploadUrl: 'u', fileUrl: 'u', fileName: 'a.bin' }) })
    vi.spyOn(r2Service, 'putToPresignedUrl').mockRejectedValue(Object.assign(new Error('forbidden'), { status: 403 }))
    const proxy = vi.spyOn(r2Service, 'uploadViaProxy')
    await expect(r2Service.uploadWithPresignedUrl('room-a', makeFile())).rejects.toThrow('forbidden')
    expect(proxy).not.toHaveBeenCalled()
    expect(isR2DirectBlocked()).toBe(false)
  })

  it('잠금 unlock: 평소엔 presigned로 받고 우리 도메인 경로를 fallbackUrl로 함께 준다', () => {
    const body = { url: 'https://acc.r2.cloudflarestorage.com/x', proxyPath: '/api/r2/locked/file/room-a/abc?exp=1&sig=s', size: 1 }
    const res = r2Service.withLockedProxy(body)
    expect(res.url).toBe(body.url)
    expect(res.fallbackUrl).toBe(`${r2Service.apiUrl}/api/r2/locked/file/room-a/abc?exp=1&sig=s`)
  })

  it('잠금 unlock: 차단 플래그가 켜진 세션은 처음부터 우리 도메인 경로로 받는다', () => {
    markR2DirectBlocked()
    const res = r2Service.withLockedProxy({ url: 'https://acc.r2.cloudflarestorage.com/x', proxyPath: '/api/r2/locked/file/room-a/abc?exp=1&sig=s' })
    expect(res.url).toBe(`${r2Service.apiUrl}/api/r2/locked/file/room-a/abc?exp=1&sig=s`)
    expect(res.fallbackUrl).toBeNull()
  })

  it('잠금 unlock: proxyPath가 없거나 이상하면(옛 서버) presigned 그대로', () => {
    markR2DirectBlocked()
    expect(r2Service.withLockedProxy({ url: 'u' })).toMatchObject({ url: 'u', fallbackUrl: null })
    expect(r2Service.withLockedProxy({ url: 'u', proxyPath: 'https://evil.test/x' })).toMatchObject({ url: 'u', fallbackUrl: null })
  })

  it('플래그가 켜진 세션의 단일 업로드는 presign 요청 없이 바로 프록시', async () => {
    markR2DirectBlocked()
    const presign = vi.spyOn(r2Service, 'uploadWithPresignedUrl')
    const proxy = vi.spyOn(r2Service, 'uploadViaProxy').mockResolvedValue({ success: true })
    await r2Service._uploadFileInner('room-a', makeFile(), {}, false)
    expect(proxy).toHaveBeenCalledTimes(1)
    expect(presign).not.toHaveBeenCalled()
  })

  it('플래그가 켜지면 sign 어댑터는 서버 호출 없이 프록시 URL을 준다', async () => {
    markR2DirectBlocked()
    const call = vi.spyOn(r2Service, 'multipartCall')
    const res = await r2Service.multipartApi.sign('room-a', { uploadId: 'U', key: 'room-a/f', size: 10, partNumbers: [1] })
    expect(call).not.toHaveBeenCalled()
    expect(res.urls[0].url).toContain('/api/r2/multipart/part?')
    const locked = await r2Service.lockedMultipartApi.sign('room-a', { uploadId: 'U', key: 'room-a/f', size: 10, partNumbers: [1] })
    expect(locked.urls[0].url).toContain('/api/r2/locked/multipart/part?')
  })

  it('플래그가 꺼져 있으면 sign은 기존대로 서버 presign', async () => {
    const call = vi.spyOn(r2Service, 'multipartCall').mockResolvedValue({ urls: [] })
    await r2Service.multipartApi.sign('room-a', { uploadId: 'U', partNumbers: [1] })
    expect(call).toHaveBeenCalledWith('room-a', 'sign', expect.anything())
  })

  it('플래그가 켜지면 다운로드 URL은 presigned 요청 없이 공개 store URL', async () => {
    markR2DirectBlocked()
    const f = vi.spyOn(globalThis, 'fetch')
    expect(await r2Service.getDownloadUrl('room-a', 'a b.png')).toBe(r2Service.getFileUrl('room-a', 'a b.png'))
    expect(await r2Service.getDownloadUrls('room-a', ['x', 'y'])).toEqual({ x: r2Service.getFileUrl('room-a', 'x'), y: r2Service.getFileUrl('room-a', 'y') })
    expect(f).not.toHaveBeenCalled()
  })
})
