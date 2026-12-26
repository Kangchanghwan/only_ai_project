import { describe, it, expect, vi, afterEach } from 'vitest'
vi.mock('../utils/storeFallback.js', () => ({ fetchOriginal: vi.fn() }))
import { fetchOriginal } from '../utils/storeFallback.js'
import { createEditRoomHooks, createLocalEditHooks, localEditFile } from './editRoom'
import { createEditorClient } from './editorClient'
import { maxVideoBytes } from '../utils/blobParts'

const MB = 1024 * 1024
const file = { name: 'a.mp4', roomId: 'r', size: 30 * MB, url: 'https://s/a.mp4' }
const hooks = () => createEditRoomHooks({ lockState: {}, files: () => [], upload: vi.fn(), remove: vi.fn() })
function response(chunks, { failAt = -1 } = {}) {
  let i = 0
  const cancel = vi.fn(async () => {})
  return { ok: true, status: 200, headers: new Headers({ 'content-length': String(chunks * MB) }), cancel,
    body: { getReader: () => ({ cancel, read: async () => { if (i === failAt) throw new TypeError('network'); return i++ < chunks ? { done: false, value: new Uint8Array(MB).fill(i) } : { done: true } } }) } }
}
afterEach(() => vi.useRealTimers())

describe('큰 영상을 메모리에 펼치지 않고 주고받기', () => {
  it('방의 영상은 순서대로 Blob 으로 모으고 진행률을 알린다', async () => {
    fetchOriginal.mockResolvedValue(response(20))
    const pct = []
    const got = await hooks().getBlob(file, { onProgress: (p) => pct.push(p) })
    expect(got.blob.size).toBe(20 * MB)
    const b = new Uint8Array(await got.blob.arrayBuffer())
    expect([b[0], b[9 * MB], b[20 * MB - 1]]).toEqual([1, 10, 20])
    expect(pct.at(-1)).toBe(100)
  })
  it('닫으면 받기를 멈춘다', async () => {
    const res = response(20)
    fetchOriginal.mockResolvedValue(res)
    const ac = new AbortController()
    const p = hooks().getBlob(file, { signal: ac.signal, onProgress: (v) => { if (v >= 20) ac.abort() } })
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(res.cancel).toHaveBeenCalled()
  })
  it('받다가 끊기면 NETWORK', async () => {
    fetchOriginal.mockResolvedValue(response(5, { failAt: 2 }))
    await expect(hooks().getBlob(file)).rejects.toMatchObject({ code: 'NETWORK' })
  })
  it('이 기기의 영상은 파일을 읽지 않고 그대로 넘긴다', async () => {
    const f = new File(['x'], 'v.mp4')
    f.arrayBuffer = vi.fn()
    const got = await createLocalEditHooks(hooks(), { files: () => [] }).getBlob(localEditFile(f))
    expect(got.blob).toBe(f)
    expect(f.arrayBuffer).not.toHaveBeenCalled()
  })
  it('크로미엄은 방 한도까지, 그 밖은 2GB', () => {
    expect(maxVideoBytes(5120 * MB, 'Mozilla/5.0 Chrome/150.0 Safari/537.36')).toBe(5120 * MB)
    expect(maxVideoBytes(5120 * MB, 'Mozilla/5.0 Firefox/150.0')).toBe(2048 * MB)
  })
})

describe('편집기 창구의 Blob', () => {
  const ORIGIN = 'https://media.clipboardapp.org'
  function mk() {
    let listener
    const frame = { postMessage: vi.fn() }
    const client = createEditorClient({ getWindow: () => frame, origin: ORIGIN, win: { addEventListener: (_, f) => { listener = f }, removeEventListener: () => {} }, timeouts: { export: 1000 } })
    return { client, send: (data) => listener({ origin: ORIGIN, source: frame, data: { cbEdit: 1, ...data } }), last: () => frame.postMessage.mock.calls.at(-1) }
  }
  it('Blob 은 참조로 넘기고, 받을 수 있는 편집기에만 Blob 결과를 요청한다', () => {
    const { client, send, last } = mk()
    const blob = new Blob(['x'])
    client.open('v.mp4', blob).catch(() => {})
    expect(last()[0].args).toEqual({ name: 'v.mp4', blob })
    expect(last()[2]).toEqual([])
    client.export().catch(() => {})
    expect(last()[0].args).toEqual({})
    send({ event: 'ready', features: ['blob'] })
    client.export().catch(() => {})
    expect(last()[0].args).toEqual({ blob: true })
    client.destroy()
  })
  it('진행률이 오는 동안은 내보내기를 끊지 않는다', async () => {
    vi.useFakeTimers()
    const { client, send } = mk()
    const r = vi.fn()
    client.export().catch(r)
    for (let i = 0; i < 5; i++) { await vi.advanceTimersByTimeAsync(900); send({ event: 'progress', pct: i }) }
    expect(r).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1100)
    expect(r.mock.calls[0][0]).toMatchObject({ code: 'TIMEOUT' })
    client.destroy()
  })
})
