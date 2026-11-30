import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { r2Service } from './r2Service'
import { clearRoomTokens, setRoomTokenRefresher } from './roomTokenStore'

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) })

describe('R2Service 목록의 폴더 정보', () => {
  beforeEach(() => { clearRoomTokens(); setRoomTokenRefresher(null) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('서버가 붙인 folder 를 파일 객체에 그대로 남긴다 (새로고침·늦게 들어온 기기도 테두리로 묶임)', async () => {
    const folder = { id: 'fold_abc123', path: ['수업자료', '2학년'], root: '수업자료', status: 'live' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(okJson({
      files: [
        { name: 'a.pdf', url: 'u', size: 1, lastModified: '2026-11-30T00:00:00Z', folder },
        { name: 'b.pdf', url: 'u', size: 1, lastModified: '2026-11-30T00:00:00Z' }
      ]
    })))
    const { files } = await r2Service.loadFiles('room-a')
    expect(files[0].folder).toEqual(folder)
    expect('folder' in files[1]).toBe(false)
  })
})
