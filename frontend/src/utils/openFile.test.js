import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../services/r2Service.js', () => ({ r2Service: { getDownloadUrl: vi.fn() } }))

import { openFileInNewTab } from './openFile.js'
import { r2Service } from '../services/r2Service.js'
import { resetR2DirectBlocked } from './r2Reachability.js'

const file = { name: 'p.png', roomId: 'r', url: 'https://store.example/r/p.png' }

describe('openFileInNewTab', () => {
  beforeEach(() => { r2Service.getDownloadUrl.mockReset() })

  it('탭을 먼저 동기 호출로 열고 presigned URL을 설정한다', async () => {
    r2Service.getDownloadUrl.mockResolvedValue('https://presigned.example/p.png')
    const tab = { location: { href: '' } }
    const open = vi.fn(() => tab)

    await openFileInNewTab(file, { open })

    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.location.href).toBe('https://presigned.example/p.png')
  })

  it('presigned 발급에 실패했을 때만 store URL을 쓴다', async () => {
    r2Service.getDownloadUrl.mockImplementation(async () => { throw new Error('down') })
    const tab = { location: { href: '' } }

    await openFileInNewTab(file, { open: () => tab })

    expect(tab.location.href).toBe(file.url)
  })

  it('팝업이 차단되어 탭이 없으면 URL로 한 번 더 열기를 시도한다', async () => {
    r2Service.getDownloadUrl.mockResolvedValue('https://presigned.example/p.png')
    const open = vi.fn(() => null)

    await openFileInNewTab(file, { open })

    expect(open).toHaveBeenLastCalledWith('https://presigned.example/p.png', '_blank')
  })

  it('R2 직접 접속이 막힌 망이면 새 탭을 store URL로 연다', async () => {
    resetR2DirectBlocked()
    r2Service.getDownloadUrl.mockResolvedValue('https://bucket.acc.r2.cloudflarestorage.com/r/p.png?X-Amz-Signature=1')
    const origFetch = global.fetch
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const tab = { location: { href: '' } }

    await openFileInNewTab(file, { open: () => tab })

    expect(tab.location.href).toBe(file.url)
    global.fetch = origFetch
    resetR2DirectBlocked()
  })
})
