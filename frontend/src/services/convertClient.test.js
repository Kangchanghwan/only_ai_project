import { describe, it, expect, afterEach } from 'vitest'
import { convertToPdf } from './convertClient'
import { EditorError } from './editorClient'

const ORIGIN = 'https://office.test'
// 가짜 편집기 창: iframe.contentWindow 자리에 들어가 postMessage 요청에 응답한다
function fakeEditor({ exportResult, ready = true, openOk = true } = {}) {
  const log = []
  const w = {
    postMessage(msg) {
      log.push(msg)
      if (!msg.method) return
      const reply = (ok, result, error) => setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: { cbEdit: 1, id: msg.id, ok, result, error }, origin: ORIGIN, source: w })), 0)
      if (msg.method === 'open') return openOk ? reply(true, {}) : reply(false, null, { code: 'OPEN_FAILED', message: 'x' })
      if (msg.method === 'export') return reply(true, exportResult)
    },
  }
  if (ready) setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: { cbEdit: 1, event: 'ready' }, origin: ORIGIN, source: w })), 5)
  return { w, log }
}
const run = (fe, extra = {}) => {
  const orig = document.createElement.bind(document)
  document.createElement = (tag) => { const el = orig(tag); if (tag === 'iframe') Object.defineProperty(el, 'contentWindow', { get: () => fe.w }); return el }
  return convertToPdf({ name: 'a.docx', bytes: new Uint8Array([1, 2, 3]).buffer, kind: 'office', locale: 'ko', origin: ORIGIN, ...extra }).finally(() => { document.createElement = orig })
}
afterEach(() => { document.body.innerHTML = '' })

describe('convertToPdf', () => {
  it('ready → open → export(pdf) 후 iframe 을 지운다', async () => {
    const fe = fakeEditor({ exportResult: { bytes: new Uint8Array([9, 9]).buffer, ext: 'pdf' } })
    const seen = []
    const origAppend = document.body.appendChild.bind(document.body)
    document.body.appendChild = (n) => { seen.push(n); return origAppend(n) }
    const r = await run(fe)
    document.body.appendChild = origAppend
    expect(r.ext).toBe('pdf')
    expect(r.bytes.byteLength).toBe(2)
    expect(fe.log.map((m) => m.method)).toEqual(['open', 'export'])
    expect(fe.log[0].args.name).toBe('a.docx')
    expect(fe.log[1].args).toEqual({ format: 'pdf' })
    const f = seen[0]
    expect(f.getAttribute('aria-hidden')).toBe('true')
    expect(f.style.left).toBe('-10000px')
    expect(f.style.width).toBe('1280px')
    expect(f.src).toContain('embed=cs')
    expect(document.querySelector('iframe')).toBeNull()
  })
  it('사진은 tool=photo', async () => {
    const fe = fakeEditor({ exportResult: { bytes: new Uint8Array([1]).buffer, ext: 'pdf' } })
    const seen = []
    const o = document.body.appendChild.bind(document.body)
    document.body.appendChild = (n) => { seen.push(n); return o(n) }
    await run(fe, { kind: 'media', name: 'a.png' })
    document.body.appendChild = o
    expect(seen[0].src).toContain('tool=photo')
  })
  it('열기 실패면 던지고 iframe 을 지운다', async () => {
    await expect(run(fakeEditor({ openOk: false }))).rejects.toBeInstanceOf(EditorError)
    expect(document.querySelector('iframe')).toBeNull()
  })
  it('ready 시간초과', async () => {
    await expect(run(fakeEditor({ ready: false }), { timeouts: { ready: 30 } })).rejects.toMatchObject({ code: 'TIMEOUT' })
  })
  it('pdf 가 아닌 결과나 빈 바이트는 실패', async () => {
    await expect(run(fakeEditor({ exportResult: { bytes: new Uint8Array([1]).buffer, ext: 'docx' } }))).rejects.toMatchObject({ code: 'BAD_EXPORT' })
    await expect(run(fakeEditor({ exportResult: { bytes: new ArrayBuffer(0), ext: 'pdf' } }))).rejects.toMatchObject({ code: 'BAD_EXPORT' })
  })
})
