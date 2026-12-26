import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', async (o) => ({ ...(await o()), useI18n: () => ({ t: (k) => k, locale: { value: 'ko' } }) }))
const tracked = []
vi.mock('../../utils/analytics', () => ({ trackEvent: (n, p) => { tracked.push([n, p]); return true } }))
import FileEditSheet from './FileEditSheet.vue'

const ev = (n) => tracked.filter(([x]) => x === n).map(([, p]) => p)
let w, client, hooks
function fakeClient(over = {}) {
  const h = {}
  return { emit: (e, d = {}) => (h[e] || []).forEach((f) => f({ event: e, ...d })), on: (e, f) => { (h[e] ||= []).push(f); return () => {} }, whenReady: async () => ({}), takesBlob: () => true, open: vi.fn(async () => ({})),
    export: vi.fn(async () => ({ bytes: new ArrayBuffer(4), ext: 'docx', mime: 'x' })), markSaved: vi.fn(async () => ({})), reply: vi.fn(), setTheme: vi.fn(async () => ({})), destroy: vi.fn(), ...over }
}
async function mk(name = '보고서.docx', { c, share, openMode } = {}) {
  client = c || fakeClient()
  const next = { roomId: 'r', name }
  hooks = { maxBytes: 1e9, getBytes: vi.fn(async (f) => ({ name: f.name, bytes: new ArrayBuffer(3) })), getBlob: vi.fn(async (f) => ({ name: f.name, blob: f.blob })), share: share || vi.fn(async () => ({ ok: true, next })), replace: vi.fn(async (cur) => ({ ok: true, next: cur, removed: true })), add: vi.fn(async () => ({ ok: true })), saveAs: vi.fn() }
  w = mount(FileEditSheet, { props: { file: { local: true, name, size: 3, blob: new Blob(['abc']) }, scope: 'ip', hooks, nameHint: name, editMeta: { trigger: 'empty_state', roomKind: 'ip' }, clientFactory: () => client, ...(openMode ? { openMode } : {}) }, attachTo: document.body })
  await flushPromises()
}
const menu = () => w.get('[data-testid="edit-save"]').trigger('click')
beforeEach(() => { tracked.length = 0; window.confirm = () => true; URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn(); vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}) })
afterEach(() => { w?.unmount(); vi.restoreAllMocks() })

describe('방에 올리지 않은 이 기기의 파일', () => {
  it('PC 문서도 새 탭이 아니라 이 화면에서 열고, 이 기기에만 있다고 알린다', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await mk('보고서.docx', { openMode: 'tab' })
    expect(open).not.toHaveBeenCalled()
    expect(w.find('[data-testid="edit-frame"]').exists()).toBe(true)
    expect(w.get('[data-testid="edit-msg"]').text()).toBe('이 기기에만 있어요')
    expect(ev('edit_open')[0]).toMatchObject({ trigger: 'empty_state' })
  })
  it('올리기 전 저장 단축키는 전송하지 않고 내려받는다', async () => {
    await mk()
    client.emit('saveRequest')
    await flushPromises()
    expect(hooks.share).not.toHaveBeenCalled()
    expect(hooks.replace).not.toHaveBeenCalled()
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)
    expect(w.get('[data-testid="edit-msg"]').text()).toContain('내려받았어요')
  })
  it('방에 올리기 → 그 다음 저장부터는 방 파일을 덮어쓴다', async () => {
    await mk()
    await menu()
    expect(w.get('[data-testid="edit-upload"]').text()).toBe('방에 올리기')
    expect(w.find('[data-testid="edit-saveas"]').exists()).toBe(false)
    await w.get('[data-testid="edit-upload"]').trigger('click')
    await flushPromises()
    expect(hooks.share).toHaveBeenCalledTimes(1)
    expect(ev('edit_save')[0]).toMatchObject({ method: 'add' })
    client.emit('saveRequest')
    await flushPromises()
    expect(hooks.share).toHaveBeenCalledTimes(1)
    expect(hooks.replace.mock.calls[0][0]).toEqual({ roomId: 'r', name: '보고서.docx' })
  })
  it('전체 공유 확인을 취소하면 오류로 보이지도 세지도 않는다', async () => {
    await mk('보고서.docx', { share: vi.fn(async () => ({ ok: false, cancelled: true })) })
    await menu()
    await w.get('[data-testid="edit-upload"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="edit-msg"]').text()).toBe('이 기기에만 있어요')
    expect(ev('edit_fail')).toEqual([])
  })
  it('이 기기의 영상 장면은 방에 바로 올리지 않는다', async () => {
    await mk('a.mp4')
    client.emit('canShareFrame', { id: '1' })
    expect(client.reply).toHaveBeenCalledWith('canShareFrame', '1', false)
  })
  it('영상: 단축키 저장은 내려받기, 만들기 버튼은 방에 올리기', async () => {
    await mk('a.mp4')
    client.emit('saveRequest', { id: '1', via: 'key' })
    await flushPromises()
    expect(hooks.share).not.toHaveBeenCalled()
    client.emit('saveRequest', { id: '2', via: 'button' })
    await flushPromises()
    expect(hooks.share).toHaveBeenCalledTimes(1)
  })
})

describe('여는 중에 닫기', () => {
  it('기다리던 요청이 끊겨도 오류로 세지 않는다', async () => {
    let reject
    const c = fakeClient({ open: vi.fn(() => new Promise((_, j) => { reject = j })) })
    await mk('보고서.docx', { c })
    await w.get('[data-testid="edit-close"]').trigger('click')
    w.unmount()
    reject(Object.assign(new Error('x'), { code: 'DESTROYED' }))
    await flushPromises()
    expect(ev('edit_fail')).toEqual([])
    expect(ev('edit_close')).toEqual([{ kind: 'office', outcome: 'closed_loading', load_ms_bucket: '<2s' }])
  })
})
