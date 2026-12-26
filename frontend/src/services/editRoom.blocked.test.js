import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
vi.mock('./r2Service.js', () => ({ r2Service: { getDownloadUrl: vi.fn(async () => 'https://a.r2.cloudflarestorage.com/x'), publicUrl: 'https://store.test' } }))
vi.mock('../utils/analytics.js', () => ({ trackEvent: vi.fn() }))
import { createEditRoomHooks } from './editRoom'

const file = { roomId: 'r', name: '가정통신문.docx', url: 'https://store.test/r/x', size: 3 }
const hooks = () => createEditRoomHooks({ lockState: {}, files: () => [], upload: vi.fn(), remove: vi.fn() })
beforeEach(() => { sessionStorage.clear(); vi.spyOn(console, 'warn').mockImplementation(() => {}) })
afterEach(() => vi.restoreAllMocks())

describe('저장소 직접 접속이 막힌 망에서 수정 열기', () => {
  it('직접 주소가 막히면 공개 주소로 다시 받아 연다', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => { if (String(u).includes('r2.cloudflarestorage')) throw new TypeError('Failed to fetch'); return new Response('abc') })
    expect((await hooks().getBytes(file)).bytes.byteLength).toBe(3)
    expect(f.mock.calls.map((c) => c[0])).toEqual(['https://a.r2.cloudflarestorage.com/x', file.url])
  })
  it('둘 다 안 되면 원인을 구분할 수 있는 코드를 남긴다', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(hooks().getBytes(file)).rejects.toMatchObject({ code: 'NETWORK' })
    globalThis.fetch.mockResolvedValue(new Response('', { status: 404 }))
    await expect(hooks().getBytes(file)).rejects.toMatchObject({ code: 'HTTP_404' })
  })
})
