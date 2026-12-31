import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal()),
  useI18n: () => ({ t: (k) => k, locale: { value: 'ko' } }),
}))

import FileEditSheet from './FileEditSheet.vue'
import { notificationService } from '../../services/notificationService'

function fakeClientFactory(opts = {}) {
  const handlers = {}
  const c = {
    calls: [],
    handlers,
    emit: (ev, d = {}) => (handlers[ev] || []).forEach((f) => f({ cbEdit: 1, event: ev, ...d })),
    on: (ev, fn) => { (handlers[ev] ||= []).push(fn); return () => {} },
    takesBlob: () => opts.takesBlob !== false,
    whenReady: () => (opts.neverReady ? new Promise(() => {}) : Promise.resolve({ editor: 'office' })),
    open: vi.fn(async (name, buf) => { c.calls.push(['open', name, buf.byteLength ?? buf]); if (opts.openFail) throw new Error('x'); return {} }),
    export: vi.fn(async (fmt) => { c.calls.push(['export', fmt]); return { bytes: new ArrayBuffer(4), ext: opts.ext || 'docx', mime: 'application/octet-stream' } }),
    markSaved: vi.fn(async () => ({})),
    reply: vi.fn(() => true),
    notice: vi.fn(() => true),
    setTheme: vi.fn(async () => ({})),
    destroy: vi.fn(),
  }
  return c
}

let wrapper, client
async function mountSheet({ shareText, file = { name: 'a.docx', roomId: 'r1', size: 100 }, upload, replace, client: cl, getBytes, add, tool, openMode } = {}) {
  client = cl || fakeClientFactory()
  const hooks = {
    maxBytes: 5 * 1024 ** 3,
    getBytes: getBytes || vi.fn(async () => ({ name: file.name, bytes: new ArrayBuffer(10) })),
    getBlob: vi.fn(async () => ({ name: file.name, blob: new Blob(['0123456789']) })),
    ...(shareText ? { shareText } : {}),
    add: add || vi.fn(async () => ({ ok: true })),
    replace: replace || vi.fn(async (cur, f, scope) => ({ ok: await (upload || (async () => true))(f, scope), next: cur, removed: true })),
  }
  wrapper = mount(FileEditSheet, { props: { file, tool, scope: 'ip', hooks, clientFactory: (o) => { client.opts = o; return client }, ...(openMode ? { openMode } : {}) }, attachTo: document.body })
  await flushPromises()
  return hooks
}
beforeEach(() => { if (typeof window.confirm !== 'function') window.confirm = () => true; if (typeof window.prompt !== 'function') window.prompt = () => null; if (window.happyDOM?.settings) window.happyDOM.settings.disableIframePageLoading = true }) // 시험 중 실제 편집기 주소로 요청이 나가지 않게
afterEach(() => { wrapper?.unmount(); vi.restoreAllMocks() })

describe('FileEditSheet shareText', () => {
  it('shareText 이벤트를 hooks.shareText(text, scope) 로 넘기고 결과를 편집기에 돌려준다', async () => {
    const shareText = vi.fn(async () => true)
    await mountSheet({ shareText, tool: 'photo', file: { name: 'a.png', roomId: 'r1', size: 1 } })
    client.emit('shareText', { id: 'q1', text: '안녕' })
    await flushPromises()
    expect(shareText).toHaveBeenCalledWith('안녕', 'ip')
    expect(client.reply).toHaveBeenCalledWith('shareText', 'q1', true)
  })
  it('실패하거나 예외면 ok:false', async () => {
    await mountSheet({ shareText: vi.fn(async () => { throw new Error('x') }), tool: 'photo', file: { name: 'a.png', roomId: 'r1', size: 1 } })
    client.emit('shareText', { id: 'q2', text: 'a' })
    await flushPromises()
    expect(client.reply).toHaveBeenCalledWith('shareText', 'q2', false)
  })
})

describe('FileEditSheet', () => {
  it('iframe 주소·allow, 로딩 문구(오피스는 처음 한 번 안내), open 뒤 ready 상태', async () => {
    await mountSheet({ client: fakeClientFactory({ neverReady: true }) })
    const fr = wrapper.get('[data-testid=edit-frame]')
    expect(fr.attributes('src')).toMatch(/^https:\/\/office\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&device=desktop&lang=ko$/)
    expect(fr.attributes('allow')).toBe('clipboard-read; clipboard-write; fullscreen; tools')
    expect(fr.attributes('allow')).toContain('tools')
    expect(wrapper.get('[data-testid=edit-loading]').text()).toContain('편집기를 불러오는 중…')
    expect(wrapper.get('[data-testid=edit-loading]').text()).toContain('처음 한 번은 시간이 걸려요')
  })
  it('한글은 한글 편집기 주소', async () => {
    await mountSheet({ file: { name: 'a.hwp', roomId: 'r1', size: 1 } })
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toMatch(/^https:\/\/hwp\.clipboardapp\.org\//)
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toContain('&device=desktop&')
    expect(wrapper.text()).not.toContain('처음 한 번은')
  })
  it('열린 뒤 로딩이 사라지고 open 에 바이트가 넘어간다', async () => {
    await mountSheet()
    expect(client.calls[0]).toEqual(['open', 'a.docx', 10])
    expect(wrapper.find('[data-testid=edit-loading]').exists()).toBe(false)
  })
  it('chrome 색으로 상단 바를 칠하고, 변경됨 점은 dirty 이벤트를 따른다', async () => {
    await mountSheet()
    client.emit('ready', { chrome: { bg: 'rgb(1, 2, 3)', fg: '#fff', border: '#999' } })
    await flushPromises()
    expect(wrapper.get('[data-testid=edit-bar]').attributes('style')).toContain('--bar-bg: rgb(1, 2, 3)')
    expect(wrapper.find('[data-testid=edit-dirty]').exists()).toBe(false)
    client.emit('dirty', { dirty: true })
    await flushPromises()
    expect(wrapper.find('[data-testid=edit-dirty]').exists()).toBe(true)
  })
  it('저장: export → 원래 이름으로 원본 덮어쓰기(replace) → markSaved', async () => {
    const replace = vi.fn(async (cur) => ({ ok: true, next: cur, removed: true }))
    const file = { name: 'a.docx', roomId: 'r1', size: 100 }
    await mountSheet({ file, replace })
    client.emit('dirty', { dirty: true })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(client.export).toHaveBeenCalledWith(undefined)
    const [cur, f, scope] = replace.mock.calls[0]
    expect(cur).toEqual(file)
    expect(f.name).toBe('a.docx')
    expect(scope).toBe('ip')
    expect(client.markSaved).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid=edit-dirty]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('저장했습니다: a.docx')
  })
  it('다른 이름으로 방에 저장: 이름을 묻고 saveAs → 이후 덮어쓰기는 새 파일 대상', async () => {
    const file = { name: 'a.docx', roomId: 'r1', size: 100 }
    const hooks = await mountSheet({ file })
    const nf = { name: 'b.docx', roomId: 'r1' }
    hooks.saveAs = vi.fn(async () => ({ ok: true, name: 'b.docx', next: nf }))
    const ask = vi.spyOn(window, 'prompt').mockReturnValue('b.docx')
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-saveas]').trigger('click')
    await flushPromises()
    expect(ask.mock.calls[0][1]).toBe('a_수정.docx')
    expect(hooks.saveAs.mock.calls[0][1].name).toBe('b.docx')
    expect(hooks.replace).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('저장했습니다: b.docx')
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(hooks.replace.mock.calls[0][0]).toEqual(nf)
  })
  it('두 번째 저장은 첫 저장이 돌려준 새 항목을 원본으로 쓴다', async () => {
    const next = { name: 'LOCKID2', roomId: 'r1', locked: true }
    const replace = vi.fn(async () => ({ ok: true, next, removed: true }))
    await mountSheet({ file: { name: 'LOCKID1', roomId: 'r1', locked: true, size: 1 }, replace, getBytes: vi.fn(async () => ({ name: '비밀.hwpx', bytes: new ArrayBuffer(3) })) })
    for (let i = 0; i < 2; i++) { await wrapper.get('[data-testid=edit-save]').trigger('click'); await wrapper.get('[data-testid=edit-upload]').trigger('click'); await flushPromises() }
    expect(replace.mock.calls[0][1].name).toBe('비밀.docx') // 가짜 편집기 ext=docx
    expect(replace.mock.calls[1][0]).toEqual(next)
  })
  it('원본 비밀번호 키를 모르면(LOCK) 저장하지 않고 안내한다', async () => {
    const replace = vi.fn(async () => ({ ok: false, code: 'LOCK' }))
    await mountSheet({ file: { name: 'ID', roomId: 'r1', locked: true, size: 1 }, replace })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(client.markSaved).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('비밀번호 확인이 끝나지 않아')
  })
  it('원본을 못 지우면 둘 다 남았다고 알린다', async () => {
    await mountSheet({ file: { name: 'old.doc', roomId: 'r1', size: 1 }, replace: vi.fn(async (c) => ({ ok: true, next: c, removed: false })) })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('둘 다 남았어요')
  })
  it('doc → docx 변환 알림과 이름', async () => {
    const replace = vi.fn(async (c) => ({ ok: true, next: c, removed: true }))
    await mountSheet({ file: { name: 'old.doc', roomId: 'r1', size: 1 }, replace, client: fakeClientFactory({ ext: 'docx' }) })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(replace.mock.calls[0][1].name).toBe('old.docx')
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('docx로 저장됩니다')
  })
  it('저장 실패하면 markSaved 를 부르지 않는다', async () => {
    await mountSheet({ upload: vi.fn(async () => false) })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    expect(client.markSaved).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toContain('저장하지 못했습니다')
  })
  it('한글 저장 메뉴: 원래 형식이 위, 내려받기는 format 지정', async () => {
    await mountSheet({ file: { name: 'a.hwpx', roomId: 'r1', size: 1 } })
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    const items = wrapper.findAll('[role=menuitem]').map((w) => w.text())
    expect(items).toEqual(['저장 (원본 덮어쓰기)', '다른 이름으로 방에 저장', 'HWPX로 내려받기', 'HWP로 내려받기'])
    URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn()
    await wrapper.get('[data-testid=edit-dl-hwp]').trigger('click')
    await flushPromises()
    expect(client.export).toHaveBeenCalledWith('hwp')
  })
  it('오피스 저장 메뉴는 내려받기 하나', async () => {
    await mountSheet()
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    expect(wrapper.findAll('[role=menuitem]').map((w) => w.text())).toEqual(['저장 (원본 덮어쓰기)', '다른 이름으로 방에 저장', '내려받기'])
  })
  it('편집기의 saveRequest(Ctrl+S) 가 오면 바로 덮어쓰기 저장한다', async () => {
    const replace = vi.fn(async (c) => ({ ok: true, next: c, removed: true }))
    await mountSheet({ replace })
    client.emit('saveRequest')
    await flushPromises()
    expect(replace).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-testid=edit-menu]').exists()).toBe(false)
  })
  it('닫기: 변경이 없으면 확인 없이, 있으면 confirm (취소하면 머문다)', async () => {
    await mountSheet()
    const back = vi.spyOn(history, 'back').mockImplementation(() => window.dispatchEvent(new PopStateEvent('popstate')))
    const conf = vi.spyOn(window, 'confirm').mockReturnValue(false)
    client.emit('dirty', { dirty: true })
    await flushPromises()
    await wrapper.get('[data-testid=edit-close]').trigger('click')
    expect(conf).toHaveBeenCalledWith('저장하지 않은 변경이 있습니다. 닫으면 사라집니다. 닫을까요?')
    expect(wrapper.emitted('close')).toBeUndefined()
    conf.mockReturnValue(true)
    await wrapper.get('[data-testid=edit-close]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    // 부모가 시트를 치우면(unmount) 오버레이 스택이 history 한 칸을 되돌린다
    wrapper.unmount(); await Promise.resolve()
    expect(back).toHaveBeenCalled()
  })
  it('깨끗하면 confirm 없이 닫힌다', async () => {
    await mountSheet()
    vi.spyOn(history, 'back').mockImplementation(() => window.dispatchEvent(new PopStateEvent('popstate')))
    const conf = vi.spyOn(window, 'confirm')
    await wrapper.get('[data-testid=edit-close]').trigger('click')
    expect(conf).not.toHaveBeenCalled()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
  it('200MB 넘으면 iframe 없이 안내 + 닫기', async () => {
    await mountSheet({ file: { name: 'big.docx', roomId: 'r1', size: 201 * 1024 * 1024 } })
    expect(wrapper.find('[data-testid=edit-frame]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=edit-error]').text()).toContain('파일이 커서 이 화면에서 수정할 수 없어요')
  })
  it('크기 때문에 못 여는 표는 내려받아 다시 올리는 길을 준다', async () => {
    const make = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const hooks = await mountSheet({ file: { name: 'big.csv', roomId: 'r1', size: 25 * 1024 * 1024 } })
    expect(wrapper.get('[data-testid=edit-big-hint]').text()).toContain('다시 올려 주세요')
    await wrapper.get('[data-testid=edit-big-download]').trigger('click')
    await flushPromises()
    expect(hooks.getBlob).toHaveBeenCalled()
    expect(make).toHaveBeenCalled()
    expect(wrapper.get('[data-testid=edit-big-hint]').text()).toContain('내려받았어요')
  })
  it('이 기기의 큰 파일과 큰 영상에는 내려받기를 보이지 않는다', async () => {
    await mountSheet({ file: { name: 'big.csv', local: true, size: 25 * 1024 * 1024 } })
    expect(wrapper.find('[data-testid=edit-big-hint]').exists()).toBe(true)
    expect(wrapper.find('[data-testid=edit-big-download]').exists()).toBe(false)
    wrapper.unmount()
    await mountSheet({ file: { name: 'big.mp4', roomId: 'r1', size: 50 * 1024 ** 3 } })
    expect(wrapper.find('[data-testid=edit-error]').exists()).toBe(true)
    expect(wrapper.find('[data-testid=edit-big-hint]').exists()).toBe(false)
  })
  it('open 실패하면 오류 문구와 닫기', async () => {
    await mountSheet({ client: fakeClientFactory({ openFail: true }) })
    expect(wrapper.get('[data-testid=edit-error]').text()).toContain('편집기를 열지 못했습니다.')
    expect(wrapper.find('[data-testid=edit-error-close]').exists()).toBe(true)
  })
  it('상태 메시지는 6초 뒤 사라진다', async () => {
    vi.useFakeTimers()
    try {
      await mountSheet()
      await wrapper.get('[data-testid=edit-save]').trigger('click')
      await wrapper.get('[data-testid=edit-upload]').trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid=edit-msg]').text()).not.toBe('')
      vi.advanceTimersByTime(6100)
      await flushPromises()
      expect(wrapper.get('[data-testid=edit-msg]').text()).toBe('')
    } finally { vi.useRealTimers() }
  })
})

describe('FileEditSheet 글 (txt·md·csv)', () => {
  it('미디어 편집기의 글 화면을 iframe 으로 열고, 문서처럼 원본에 덮어쓴다', async () => {
    const replace = vi.fn(async (cur) => ({ ok: true, next: cur, removed: true }))
    await mountSheet({ file: { name: '명단.csv', roomId: 'r1', size: 100 }, replace, client: fakeClientFactory({ ext: 'csv' }) })
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toMatch(/^https:\/\/media\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&tool=text&device=desktop&lang=ko$/)
    client.emit('saveRequest', { via: 'key' })
    await flushPromises()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(replace.mock.calls[0][1].name).toBe('명단.csv')
  })
  it('PC 에서도 새 탭을 열지 않는다', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    mount(FileEditSheet, { props: { file: { name: 'a.md', roomId: 'r1', size: 1 }, scope: 'ip', hooks: { maxBytes: 1e9, getBytes: async () => ({ name: 'a.md', bytes: new ArrayBuffer(1) }) } } }).unmount()
    expect(open).not.toHaveBeenCalled()
  })
  it('20MB 를 넘으면 열지 않고 안내한다', async () => {
    await mountSheet({ file: { name: 'a.txt', roomId: 'r1', size: 21 * 1024 * 1024 } })
    expect(wrapper.find('[data-testid=edit-frame]').exists()).toBe(false)
    expect(wrapper.text()).toContain('최대 20MB')
  })
})

describe('FileEditSheet media', () => {
  it('사진: tool/device/lang 주소, open 뒤 저장 메뉴는 새 파일로 올리기 → add (원본 -edited 이름, replace 미호출)', async () => {
    const file = { name: '여행 사진.jpg', roomId: 'r1', size: 100 }
    const hooks = await mountSheet({ file, client: fakeClientFactory({ ext: 'jpg' }) })
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toMatch(/^https:\/\/media\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&tool=photo&device=(phone|desktop)&lang=ko$/)
    expect(client.calls[0][0]).toBe('open')
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    expect(wrapper.get('[data-testid=edit-upload]').text()).toBe('방에 새 파일로 올리기')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    const [cur, f, scope] = hooks.add.mock.calls[0]
    expect(cur).toEqual(file)
    expect(f.name).toBe('여행 사진-edited.jpg')
    expect(scope).toBe('ip')
    expect(hooks.replace).not.toHaveBeenCalled()
    expect(client.markSaved).toHaveBeenCalledOnce()
    expect(localStorage.getItem('cs.mediaEditSeen')).toBe('1')
  })
  it('사인: open/getBytes 없이 ready 만 기다리고, 내보내면 signature-날짜.png 로 add(null)', async () => {
    const hooks = await mountSheet({ file: null, tool: 'sign', client: fakeClientFactory({ ext: 'png' }) })
    expect(hooks.getBytes).not.toHaveBeenCalled()
    expect(client.open).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toContain('tool=sign')
    expect(wrapper.find('[data-testid=edit-loading]').exists()).toBe(false)
    client.emit('dirty', { dirty: true })
    await flushPromises()
    expect(wrapper.find('[data-testid=edit-dirty]').exists()).toBe(true)
    await wrapper.get('[data-testid=edit-save]').trigger('click')
    await wrapper.get('[data-testid=edit-upload]').trigger('click')
    await flushPromises()
    const [cur, f] = hooks.add.mock.calls[0]
    expect(cur).toBeNull()
    expect(f.name).toMatch(/^signature-\d{8}-\d{4}\.png$/)
  })
  it('영상 프레임: 받을 수 있다고 답하고, PNG 를 새 파일로 add 한 뒤 결과를 돌려준다. 편집 변경은 저장 처리하지 않는다', async () => {
    const file = { name: '여행.mp4', roomId: 'r1', size: 100 }
    const hooks = await mountSheet({ file })
    client.emit('canShareFrame', { id: 'c1' })
    expect(client.reply).toHaveBeenCalledWith('canShareFrame', 'c1', true)
    client.emit('dirty', { dirty: true })
    client.emit('shareFrame', { id: 'f1', name: '여행_00-12.400.png', bytes: new ArrayBuffer(8) })
    await flushPromises()
    const [cur, f, scope] = hooks.add.mock.calls[0]
    expect(cur).toEqual(file)
    expect([f.name, f.type, f.size, scope]).toEqual(['여행_00-12.400.png', 'image/png', 8, 'ip'])
    expect(client.reply).toHaveBeenCalledWith('shareFrame', 'f1', true)
    expect(client.markSaved).not.toHaveBeenCalled()
    expect(client.export).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid=edit-dirty]').exists()).toBe(true)
  })
  it('영상 프레임: 올리기 실패·예외·빈 바이트는 ok:false, 영상이 아니면 받지 않는다', async () => {
    const add = vi.fn().mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error('x'))
    await mountSheet({ file: { name: 'a.mp4', roomId: 'r1', size: 1 }, add })
    client.emit('shareFrame', { id: 'f1', name: 'a.png', bytes: new ArrayBuffer(8) }); await flushPromises()
    client.emit('shareFrame', { id: 'f2', name: 'a.png', bytes: new ArrayBuffer(8) }); await flushPromises()
    client.emit('shareFrame', { id: 'f3', name: 'a.png', bytes: new ArrayBuffer(0) }); await flushPromises()
    for (const id of ['f1', 'f2', 'f3']) expect(client.reply).toHaveBeenCalledWith('shareFrame', id, false)
    expect(add).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    const hooks = await mountSheet({ file: { name: 'a.png', roomId: 'r1', size: 1 } })
    client.emit('canShareFrame', { id: 'c2' })
    client.emit('shareFrame', { id: 'f4', name: 'a.png', bytes: new ArrayBuffer(8) }); await flushPromises()
    expect(client.reply).toHaveBeenCalledWith('canShareFrame', 'c2', false)
    expect(client.reply).toHaveBeenCalledWith('shareFrame', 'f4', false)
    expect(hooks.add).not.toHaveBeenCalled()
  })
  it('progress 이벤트를 바에 처리 중 NN% 로 보여 준다', async () => {
    await mountSheet({ file: { name: 'a.png', roomId: 'r1', size: 1 } })
    client.emit('progress', { pct: 42, label: 'x' })
    await flushPromises()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toBe('처리 중 42%')
  })

  it('만들기가 끝나면(pct 없음) 처리 중 0% 를 남기지 않는다', async () => {
    await mountSheet({ file: { name: 'a.png', roomId: 'r1', size: 1 } })
    client.emit('progress', { pct: 42, label: 'x' })
    await flushPromises()
    expect(wrapper.get('[data-testid=edit-msg]').text()).toBe('처리 중 42%')
    client.emit('progress', { pct: null, label: '' })
    await flushPromises()
    expect(wrapper.get('[data-testid=edit-msg]').text()).not.toContain('처리 중')
  })
  it('영상은 GB 단위도 Blob 으로 열고 Blob 결과를 올린다. 사진은 200MB 초과면 열지 않는다', async () => {
    const hooks = await mountSheet({ file: { name: 'a.mp4', roomId: 'r1', size: 1.5 * 1024 ** 3 } })
    expect(wrapper.find('[data-testid=edit-error]').exists()).toBe(false)
    expect(hooks.getBytes).not.toHaveBeenCalled()
    expect(client.calls[0][2]).toBeInstanceOf(Blob)
    client.export = vi.fn(async () => ({ bytes: new ArrayBuffer(0), blob: new Blob(['result']), ext: 'mp4', mime: 'video/mp4' }))
    client.emit('saveRequest', { id: '1', via: 'button' }); await flushPromises()
    expect(hooks.add.mock.calls[0][1].size).toBe(6)
    const { signal } = hooks.getBlob.mock.calls[0][1]
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true) // 닫으면 받던 것을 멈춘다
    await mountSheet({ file: { name: 'a.mp4', roomId: 'r1', size: 6 * 1024 ** 3 } })
    expect(wrapper.get('[data-testid=edit-error]').text()).toContain('GB')
    wrapper.unmount()
    await mountSheet({ file: { name: 'a.mp4', roomId: 'r1', size: 10 }, client: fakeClientFactory({ takesBlob: false }) })
    expect(client.calls[0][2]).toBe(10) // Blob 을 모르는 편집기에는 예전처럼 바이트로
    wrapper.unmount()
    await mountSheet({ file: { name: 'a.jpg', roomId: 'r1', size: 300 * 1024 * 1024 } })
    expect(wrapper.find('[data-testid=edit-error]').exists()).toBe(true)
  })
})


describe('FileEditSheet 새 탭 (openMode tab)', () => {
  function fakePopup() { return { closed: false, focus: vi.fn(), close: vi.fn(function () { this.closed = true }) } }
  it('iframe 없이 window.open(편집기 주소, _blank) 로 열고, 창구의 대상 창은 그 새 탭이다', async () => {
    const pop = fakePopup()
    const open = vi.spyOn(window, 'open').mockReturnValue(pop)
    await mountSheet({ openMode: 'tab' })
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toMatch(/^https:\/\/office\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&device=desktop&lang=ko$/)
    expect(open.mock.calls[0][1]).toBe('_blank')
    expect(wrapper.find('[data-testid=edit-frame]').exists()).toBe(false)
    expect(client.opts.getWindow()).toBe(pop)
    expect(client.calls[0]).toEqual(['open', 'a.docx', 10])
    expect(wrapper.get('[data-testid=edit-tab]').text()).toContain('편집기를 새 탭에서 열었어요')
    await wrapper.get('[data-testid=edit-tab-go]').trigger('click')
    expect(pop.focus).toHaveBeenCalled()
  })
  it('팝업이 막히면 안내와 버튼, 누르면 다시 열고 파일을 넘긴다', async () => {
    const pop = fakePopup()
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(null).mockReturnValue(pop)
    await mountSheet({ openMode: 'tab' })
    expect(wrapper.get('[data-testid=edit-tab]').text()).toContain('브라우저가 새 탭을 막았어요')
    expect(client.calls).toEqual([])
    await wrapper.get('[data-testid=edit-tab-open]').trigger('click')
    await flushPromises()
    expect(open).toHaveBeenCalledTimes(2)
    expect(client.calls[0]).toEqual(['open', 'a.docx', 10])
  })
  it('편집기 탭의 saveRequest(id) 에 응답하고 덮어쓴 뒤 결과를 편집기 탭에 notice 로 알린다', async () => {
    vi.spyOn(window, 'open').mockReturnValue(fakePopup())
    const hooks = await mountSheet({ openMode: 'tab' })
    client.emit('saveRequest', { id: 's1' })
    await flushPromises()
    expect(client.reply).toHaveBeenCalledWith('saveRequest', 's1', true)
    expect(hooks.replace).toHaveBeenCalled()
    expect(client.notice).toHaveBeenCalledWith('방에 저장했어요: a.docx. 다 고쳤으면 이 탭을 닫아도 돼요.', 'info')
  })
  it('열리면 저장 방법을, 고치기 시작하면 아직 저장 전임을 편집기 탭에 한 번씩 알린다', async () => {
    vi.spyOn(window, 'open').mockReturnValue(fakePopup())
    await mountSheet({ openMode: 'tab' })
    expect(client.notice).toHaveBeenCalledTimes(1)
    expect(client.notice.mock.calls[0][0]).toContain('방에 있는 파일에 저장돼요')
    client.emit('dirty', { dirty: true })
    client.emit('dirty', { dirty: true })
    expect(client.notice).toHaveBeenCalledTimes(2)
    expect(client.notice.mock.calls[1][0]).toContain('아직 방에 저장되지 않았어요')
  })
  it('저장하지 않고 편집기 탭을 닫으면 방의 파일이 그대로임을 알린다', async () => {
    vi.useFakeTimers()
    const info = vi.spyOn(notificationService, 'showInfo').mockImplementation(() => {})
    try {
      const pop = fakePopup()
      vi.spyOn(window, 'open').mockReturnValue(pop)
      await mountSheet({ openMode: 'tab' })
      client.emit('dirty', { dirty: true })
      pop.closed = true
      vi.advanceTimersByTime(900)
      expect(info.mock.calls[0][0]).toContain('a.docx')
    } finally { vi.useRealTimers() }
  })
  it('저장 실패도 편집기 탭에 error 로 알린다', async () => {
    vi.spyOn(window, 'open').mockReturnValue(fakePopup())
    await mountSheet({ openMode: 'tab', upload: async () => false })
    client.emit('saveRequest', { id: 's2' })
    await flushPromises()
    expect(client.notice).toHaveBeenCalledWith('저장하지 못했습니다.', 'error')
  })
  it('편집기 탭을 닫으면 시트도 닫힌다', async () => {
    vi.useFakeTimers()
    try {
      const pop = fakePopup()
      vi.spyOn(window, 'open').mockReturnValue(pop)
      await mountSheet({ openMode: 'tab' })
      pop.closed = true
      vi.advanceTimersByTime(900)
      expect(wrapper.emitted('close')).toBeTruthy()
    } finally { vi.useRealTimers() }
  })
  it('✕ 로 닫으면 편집기 탭도 닫는다', async () => {
    const pop = fakePopup()
    vi.spyOn(window, 'open').mockReturnValue(pop)
    await mountSheet({ openMode: 'tab' })
    await wrapper.get('[data-testid=edit-close]').trigger('click')
    expect(pop.close).toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeTruthy()
  })
  it('iframe 경로의 saveRequest(id 없음)에는 응답하지 않는다', async () => {
    await mountSheet()
    client.emit('saveRequest')
    await flushPromises()
    expect(client.reply).not.toHaveBeenCalledWith('saveRequest', expect.anything(), expect.anything())
    expect(client.notice).not.toHaveBeenCalled()
  })
})

describe('FileEditSheet 휴대폰 텍스트 모드', () => {
  function asPhone() {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
    vi.spyOn(window.screen, 'width', 'get').mockReturnValue(390)
    vi.spyOn(window.screen, 'height', 'get').mockReturnValue(844)
  }
  it('휴대폰이면 오피스 편집기 주소에 device=phone', async () => {
    asPhone()
    await mountSheet({ client: fakeClientFactory({ neverReady: true }) })
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toMatch(/^https:\/\/office\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&device=phone&lang=ko$/)
  })
  it('휴대폰이면 한글 편집기 주소에 device=phone', async () => {
    asPhone()
    await mountSheet({ file: { name: 'a.hwp', roomId: 'r1', size: 1 }, client: fakeClientFactory({ neverReady: true }) })
    expect(wrapper.get('[data-testid=edit-frame]').attributes('src')).toMatch(/^https:\/\/hwp\.clipboardapp\.org\/\?embed=cs&theme=(light|dark)&device=phone&lang=ko$/)
  })
})
