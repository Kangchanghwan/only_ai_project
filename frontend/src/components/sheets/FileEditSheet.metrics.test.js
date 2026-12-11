import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal()),
  useI18n: () => ({ t: (k) => k, locale: { value: 'ko' } }),
}))
const tracked = []
vi.mock('../../utils/analytics', () => ({ trackEvent: (n, p) => { tracked.push([n, p]); return true } }))

import FileEditSheet from './FileEditSheet.vue'
import { createEditMetrics, loadMsBucket, editSecBucket, codeOf } from '../../utils/editMetrics'
import { trackUploadFileInfo } from '../../utils/uploadMeta'

const SECRET = '비밀계획서'

function fakeClient(opts = {}) {
  const handlers = {}
  const c = {
    handlers,
    emit: (ev, d = {}) => (handlers[ev] || []).forEach((f) => f({ cbEdit: 1, event: ev, ...d })),
    on: (ev, fn) => { (handlers[ev] ||= []).push(fn); return () => {} },
    whenReady: () => (opts.readyErr ? Promise.reject(Object.assign(new Error('늦음 ' + SECRET), { code: 'TIMEOUT' })) : Promise.resolve({})),
    open: vi.fn(async () => { if (opts.openErr) throw Object.assign(new Error(SECRET), { code: 'POST_FAILED' }); return {} }),
    export: vi.fn(async () => { if (opts.exportErr) throw Object.assign(new Error(SECRET), { code: 'EXPORT_X' }); return { bytes: new ArrayBuffer(4), ext: opts.ext || 'docx', mime: 'x' } }),
    markSaved: vi.fn(async () => ({})),
    reply: vi.fn(),
    setTheme: vi.fn(async () => ({})),
    destroy: vi.fn(),
  }
  return c
}

let wrapper, client
async function mountSheet({ file = { name: `${SECRET}.docx`, roomId: 'r1', size: 2 * 1024 * 1024 }, tool, hooks = {}, c, meta, nameHint } = {}) {
  client = c || fakeClient()
  const h = {
    maxBytes: 5 * 1024 ** 3,
    getBytes: vi.fn(async () => ({ name: file?.name || '', bytes: new ArrayBuffer(10) })),
    add: vi.fn(async () => ({ ok: true })),
    replace: vi.fn(async (cur) => ({ ok: true, next: cur, removed: true })),
    saveAs: vi.fn(async (cur) => ({ ok: true, next: cur, name: 'x.docx' })),
    ...hooks,
  }
  wrapper = mount(FileEditSheet, { props: { file, tool, scope: 'ip', hooks: h, nameHint, editMeta: meta ?? { trigger: 'name', roomKind: 'ip' }, clientFactory: () => client }, attachTo: document.body })
  await flushPromises()
  return h
}
const ev = (name) => tracked.filter(([n]) => n === name).map(([, p]) => p)
const noName = () => expect(JSON.stringify(tracked)).not.toContain(SECRET)

beforeEach(() => { tracked.length = 0; window.confirm = () => true; window.prompt = () => `${SECRET}_새이름` })
afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks() })

describe('수정 측정 edit_*', () => {
  it('열기 성공: edit_open, edit_ready', async () => {
    await mountSheet()
    expect(ev('edit_open')).toEqual([{ kind: 'office', ext: 'docx', size_bucket: '1_10m', locked: 'no', room_kind: 'ip', trigger: 'name' }])
    expect(ev('edit_ready')).toHaveLength(1)
    expect(ev('edit_ready')[0]).toMatchObject({ kind: 'office', ext: 'docx', load_ms_bucket: '<2s' })
    noName()
  })
  it('잠긴 파일과 사인 열기', async () => {
    await mountSheet({ file: { name: 'x', roomId: 'r', size: 5, locked: true }, nameHint: `${SECRET}.hwpx`, meta: { trigger: 'menu', roomKind: 'group' } })
    expect(ev('edit_open')[0]).toMatchObject({ kind: 'hwp', ext: 'hwpx', locked: 'yes', room_kind: 'group', trigger: 'menu' })
    wrapper.unmount(); tracked.length = 0
    await mountSheet({ file: null, tool: 'sign', meta: { trigger: 'sign_button', roomKind: 'global' } })
    expect(ev('edit_open')[0]).toMatchObject({ kind: 'sign', ext: 'none', trigger: 'sign_button' })
    expect(ev('edit_ready')).toHaveLength(1)
  })
  it('준비 시간 초과: edit_fail load TIMEOUT', async () => {
    await mountSheet({ c: fakeClient({ readyErr: true }) })
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'load', code: 'TIMEOUT' }])
    expect(ev('edit_ready')).toHaveLength(0)
    noName()
  })
  it('열기 실패: edit_fail open', async () => {
    await mountSheet({ c: fakeClient({ openErr: true }) })
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'open', code: 'POST_FAILED' }])
    noName()
  })
  it('파일 받기 실패와 너무 큼', async () => {
    await mountSheet({ hooks: { getBytes: vi.fn(async () => { throw new Error('HTTP 404 ' + SECRET) }) } })
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'fetch', code: 'unknown' }])
    wrapper.unmount(); tracked.length = 0
    await mountSheet({ file: { name: `${SECRET}.png`, roomId: 'r', size: 300 * 1024 * 1024 } })
    expect(ev('edit_fail')).toEqual([{ kind: 'photo', stage: 'too_large', code: 'SIZE' }])
    noName()
  })
  it('엔진 오류: edit_fail engine', async () => {
    await mountSheet()
    client.emit('error', { code: 'CRASH', message: SECRET })
    await flushPromises()
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'engine', code: 'CRASH' }])
    noName()
  })
  it('첫 변경은 시트당 한 번', async () => {
    await mountSheet()
    client.emit('dirty', { dirty: true }); client.emit('dirty', { dirty: false }); client.emit('dirty', { dirty: true })
    expect(ev('edit_first_change')).toEqual([{ kind: 'office' }])
  })
  it('메뉴 덮어쓰기 저장', async () => {
    const h = await mountSheet()
    await wrapper.get('[data-testid="edit-save"]').trigger('click')
    await wrapper.get('[data-testid="edit-upload"]').trigger('click')
    await flushPromises()
    expect(h.replace).toHaveBeenCalled()
    expect(ev('edit_save')).toEqual([{ kind: 'office', method: 'overwrite', trigger: 'menu', edit_sec_bucket: '<30s', ext_changed: 'no' }])
    noName()
  })
  it('단축키 저장 + 확장자 변환', async () => {
    await mountSheet({ file: { name: `${SECRET}.doc`, roomId: 'r', size: 5 }, c: fakeClient({ ext: 'docx' }) })
    client.emit('saveRequest')
    await flushPromises()
    expect(ev('edit_save')).toEqual([{ kind: 'office', method: 'overwrite', trigger: 'shortcut', edit_sec_bucket: '<30s', ext_changed: 'yes' }])
    noName()
  })
  it('다른 이름으로 저장 (입력한 이름은 보내지 않음)', async () => {
    await mountSheet()
    await wrapper.get('[data-testid="edit-save"]').trigger('click')
    await wrapper.get('[data-testid="edit-saveas"]').trigger('click')
    await flushPromises()
    expect(ev('edit_save')).toEqual([{ kind: 'office', method: 'save_as', trigger: 'menu', edit_sec_bucket: '<30s', ext_changed: 'no' }])
    noName()
  })
  it('사진 새 파일 추가', async () => {
    const h = await mountSheet({ file: { name: `${SECRET}.png`, roomId: 'r', size: 5 }, tool: undefined })
    await wrapper.get('[data-testid="edit-save"]').trigger('click')
    await wrapper.get('[data-testid="edit-upload"]').trigger('click')
    await flushPromises()
    expect(h.add).toHaveBeenCalled()
    expect(ev('edit_save')).toEqual([{ kind: 'photo', method: 'add', trigger: 'menu', edit_sec_bucket: '<30s', ext_changed: 'no' }])
    expect(ev('media_edit_save')).toEqual([{ tool: 'photo', method: 'room' }])
    expect(ev('media_edit_open')).toEqual([{ tool: 'photo' }])
    noName()
  })
  it('내려받기 hwpx → hwp: edit_export', async () => {
    await mountSheet({ file: { name: `${SECRET}.hwpx`, roomId: 'r', size: 5 }, c: fakeClient({ ext: 'hwp' }) })
    URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn()
    await wrapper.get('[data-testid="edit-save"]').trigger('click')
    await wrapper.get('[data-testid="edit-dl-hwp"]').trigger('click')
    await flushPromises()
    expect(ev('edit_export')).toEqual([{ kind: 'hwp', from_ext: 'hwpx', to_ext: 'hwp' }])
    noName()
  })
  it('내보내기 실패: edit_fail export', async () => {
    await mountSheet({ c: fakeClient({ exportErr: true }) })
    client.emit('saveRequest')
    await flushPromises()
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'export', code: 'EXPORT_X' }])
    noName()
  })
  it('잠금 실패: edit_fail lock, 올리기 실패: upload', async () => {
    await mountSheet({ hooks: { replace: vi.fn(async () => ({ ok: false, code: 'LOCK' })) } })
    client.emit('saveRequest'); await flushPromises()
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'lock', code: 'LOCK' }])
    expect(ev('edit_save')).toHaveLength(0)
    wrapper.unmount(); tracked.length = 0
    await mountSheet({ hooks: { replace: vi.fn(async () => ({ ok: false })) } })
    client.emit('saveRequest'); await flushPromises()
    expect(ev('edit_fail')).toEqual([{ kind: 'office', stage: 'upload', code: 'FAILED' }])
  })
  it('OCR 글 보내기 실패: share_text (글은 보내지 않음)', async () => {
    await mountSheet({ file: { name: 'a.png', roomId: 'r', size: 5 }, hooks: { shareText: vi.fn(async () => false) } })
    client.emit('shareText', { id: 'q', text: SECRET })
    await flushPromises()
    expect(ev('edit_fail')).toEqual([{ kind: 'photo', stage: 'share_text', code: 'FAILED' }])
    noName()
  })
  it('닫기: no_change', async () => {
    await mountSheet()
    await wrapper.get('[data-testid="edit-close"]').trigger('click')
    await flushPromises(); window.dispatchEvent(new PopStateEvent('popstate'))
    expect(ev('edit_close')).toEqual([{ kind: 'office', outcome: 'no_change' }])
  })
  it('닫기: saved 와 discarded', async () => {
    await mountSheet()
    client.emit('saveRequest'); await flushPromises()
    client.emit('dirty', { dirty: false })
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(ev('edit_close')).toEqual([{ kind: 'office', outcome: 'saved' }])
    wrapper.unmount(); tracked.length = 0
    await mountSheet()
    client.emit('dirty', { dirty: true })
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(ev('edit_close')).toEqual([{ kind: 'office', outcome: 'discarded' }])
  })
})

describe('editMetrics 단위', () => {
  it('범주 경계', () => {
    expect([1999, 2000, 5000, 15000, 60000].map(loadMsBucket)).toEqual(['<2s', '2-5s', '5-15s', '15-60s', '60s+'])
    expect([29999, 30000, 120000, 600000].map(editSecBucket)).toEqual(['<30s', '30s-2m', '2-10m', '10m+'])
  })
  it('codeOf 는 메시지를 쓰지 않고 40자로 자른다', () => {
    expect(codeOf(new Error('파일 이름.docx'))).toBe('unknown')
    expect(codeOf({ code: 'A'.repeat(60) })).toHaveLength(40)
    expect(codeOf({ code: '이름 있음' })).toBe('unknown')
  })
  it('track 이 던져도 예외가 나가지 않는다', () => {
    const m = createEditMetrics({ kind: 'hwp', track: () => { throw new Error('x') } })
    expect(() => { m.open(); m.ready(); m.save('add'); m.close(false) }).not.toThrow()
  })
  it('업로드 측정: via 는 수정 업로드에만', () => {
    const t = vi.fn()
    trackUploadFileInfo([{ name: `${SECRET}.docx`, size: 5 }], 'ip', t)
    trackUploadFileInfo([{ name: `${SECRET}.docx`, size: 5 }], 'ip', t, { via: 'edit' })
    expect(t.mock.calls[0][1]).toEqual({ ext: 'docx', size_bucket: 'lt1m', scope: 'ip' })
    expect(t.mock.calls[1][1]).toEqual({ ext: 'docx', size_bucket: 'lt1m', scope: 'ip', via: 'edit' })
  })
})
