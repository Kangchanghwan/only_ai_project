/**
 * "PDF로 변환": 화면 밖 숨은 iframe 에 편집기를 띄워 cbEdit v1 로 ready → open(원본 바이트) → export('pdf') → 닫기.
 * 편집기 출처·언어·버전 처리는 FileEditSheet 와 같은 규칙을 쓴다.
 */
import { createEditorClient, EditorError } from './editorClient.js'
import { editorLangOf } from '../utils/editorLang.js'

const ORIGINS = {
  hwp: () => import.meta.env.VITE_HWP_EDITOR_ORIGIN || 'https://hwp.clipboardapp.org',
  office: () => import.meta.env.VITE_OFFICE_EDITOR_ORIGIN || 'https://office.clipboardapp.org',
  media: () => import.meta.env.VITE_MEDIA_EDITOR_ORIGIN || 'https://media.clipboardapp.org',
}

export function editorOriginOf(kind) {
  return String(ORIGINS[kind]()).replace(/\/+$/, '')
}

/**
 * @param {{ name:string, bytes:ArrayBuffer, kind:'hwp'|'office'|'media', locale?:string, theme?:string, phone?:boolean,
 *   timeouts?:object, doc?:Document, win?:Window, origin?:string, clientFactory?:Function }} o
 * @returns {Promise<{ bytes:ArrayBuffer, ext:string }>} 실패하면 EditorError 를 던진다 (아무것도 돌려주지 않는다)
 */
export async function convertToPdf(o) {
  const { name, kind, locale, theme = 'dark', phone = false, timeouts = {}, doc = document, win = window } = o
  const origin = o.origin || editorOriginOf(kind)
  const src = `${origin}/?embed=cs&theme=${theme === 'light' ? 'light' : 'dark'}` + (kind === 'media' ? '&tool=photo' : '') +
    `&device=${phone ? 'phone' : 'desktop'}&lang=${editorLangOf(kind, locale)}`
  const frame = doc.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('tabindex', '-1')
  frame.setAttribute('data-testid', 'convert-frame')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:900px;border:0;opacity:0;pointer-events:none'
  frame.src = src
  doc.body.appendChild(frame)
  const make = o.clientFactory || ((x) => createEditorClient(x))
  const client = make({ getWindow: () => frame.contentWindow || null, origin, win, timeouts: { export: 120000, ...timeouts } })
  let engineError = null
  const off = client.on('error', (d) => { engineError = d })
  try {
    await client.whenReady()
    await client.open(name, o.bytes)
    if (engineError) throw new EditorError('ENGINE', 'editor error')
    const r = await client.export('pdf')
    const ext = String(r?.ext || '').replace(/^\./, '').toLowerCase()
    if (!r?.bytes || (ext && ext !== 'pdf') || !(r.bytes.byteLength > 0)) throw new EditorError('BAD_EXPORT', 'no pdf')
    return { bytes: r.bytes, ext: 'pdf' }
  } finally {
    try { off?.() } catch { /* 무시 */ }
    client.destroy()
    frame.remove()
  }
}
