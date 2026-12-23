import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { registerAgentTools } from './webmcp'

function makeCtx({ scope = 'ip', confirmed = false, ensure = true, sent = true } = {}) {
  return {
    roomManager: { roomIds: { value: ['r1'] } },
    shareScope: { scope: { value: scope } },
    publicGuard: { isConfirmed: vi.fn(() => confirmed), ensure: vi.fn(async () => ensure) },
    handleAddText: vi.fn(async () => sent),
    uploadFiles: vi.fn(async () => sent),
    lockState: { getLock: vi.fn(() => ({ salt: 'SECRET' })) },
    devicesStore: {
      mySocketId: 'me',
      myIdentity: null,
      devicesForScope: () => [{ socketId: 'me', name: 'my phone' }, { socketId: 'b', name: 'Bob laptop' }]
    }
  }
}

async function setup(ctx) {
  const tools = {}
  document.modelContext = { registerTool: vi.fn(async (t) => { tools[t.name] = t }) }
  await registerAgentTools(ctx)
  return tools
}

describe('webmcp tools', () => {
  beforeEach(() => { delete document.modelContext })
  afterEach(() => { delete document.modelContext })

  it('(a) registers exactly send_text, send_file_from_text and get_status', async () => {
    const tools = await setup(makeCtx())
    expect(Object.keys(tools).sort()).toEqual(['get_status', 'send_file_from_text', 'send_text'])
    expect(document.modelContext.registerTool).toHaveBeenCalledTimes(3)
  })

  it('(b) does nothing without document.modelContext', async () => {
    await expect(registerAgentTools(makeCtx())).resolves.toBeUndefined()
    expect(document.modelContext).toBeUndefined()
  })

  it('(c) everyone + declined confirmation does not send', async () => {
    const ctx = makeCtx({ ensure: false })
    const tools = await setup(ctx)
    const out = await tools.send_text.execute({ text: 'hi', scope: 'everyone' })
    expect(ctx.publicGuard.ensure).toHaveBeenCalledWith('global')
    expect(ctx.handleAddText).not.toHaveBeenCalled()
    expect(out).toEqual({ sent: false, reason: 'user_declined' })
  })

  it('everyone + already confirmed skips the dialog but still sends', async () => {
    const ctx = makeCtx({ confirmed: true })
    const tools = await setup(ctx)
    const out = await tools.send_text.execute({ text: 'hi', scope: 'everyone' })
    expect(ctx.publicGuard.ensure).not.toHaveBeenCalled()
    expect(ctx.handleAddText).toHaveBeenCalledWith('hi', 'global')
    expect(out.sent).toBe(true)
  })

  it('current scope that is global also asks for confirmation', async () => {
    const ctx = makeCtx({ scope: 'global', ensure: false })
    const tools = await setup(ctx)
    const out = await tools.send_text.execute({ text: 'hi' })
    expect(ctx.handleAddText).not.toHaveBeenCalled()
    expect(out.reason).toBe('user_declined')
  })

  it('(d) happy path calls handleAddText without override for current scope', async () => {
    const ctx = makeCtx()
    const tools = await setup(ctx)
    const out = await tools.send_text.execute({ text: 'hello' })
    expect(ctx.handleAddText).toHaveBeenCalledWith('hello', undefined)
    expect(out).toEqual({ sent: true, scope: 'same_network', devices: 1, keptMinutes: 1440, deletedMinutesAfterEveryoneLeaves: 10 })
  })

  it('same_network maps to ip', async () => {
    const ctx = makeCtx({ scope: 'global', confirmed: true })
    const tools = await setup(ctx)
    await tools.send_text.execute({ text: 'x', scope: 'same_network' })
    expect(ctx.handleAddText).toHaveBeenCalledWith('x', 'ip')
  })

  it('(e) rejects empty and too-long text', async () => {
    const ctx = makeCtx()
    const tools = await setup(ctx)
    expect((await tools.send_text.execute({ text: '   ' })).sent).toBe(false)
    expect((await tools.send_text.execute({})).sent).toBe(false)
    expect((await tools.send_text.execute({ text: 'a'.repeat(96 * 1024 + 1) })).sent).toBe(false)
    expect((await tools.send_text.execute({ text: 'a', scope: 'bogus' })).reason).toBe('invalid_scope')
    expect(ctx.handleAddText).not.toHaveBeenCalled()
  })

  it('(f) get_status exposes only counts and flags', async () => {
    const tools = await setup(makeCtx())
    expect(tools.get_status.annotations).toEqual({ readOnlyHint: true })
    const out = await tools.get_status.execute()
    expect(Object.keys(out).sort()).toEqual(['connectedDevices', 'locked', 'roomType'])
    expect(out).toEqual({ roomType: 'same_network', connectedDevices: 2, locked: true })
    expect(JSON.stringify(out)).not.toMatch(/Bob|phone|SECRET/)
  })

  describe('send_file_from_text', () => {
    it('happy path uploads a File with the right name, type and content', async () => {
      const ctx = makeCtx()
      const tools = await setup(ctx)
      const out = await tools.send_file_from_text.execute({ file_name: 'table.csv', content: 'a,b\n1,2' })
      expect(ctx.uploadFiles).toHaveBeenCalledTimes(1)
      const [files, override] = ctx.uploadFiles.mock.calls[0]
      expect(override).toBeUndefined()
      expect(files).toHaveLength(1)
      expect(files[0]).toBeInstanceOf(File)
      expect(files[0].name).toBe('table.csv')
      expect(files[0].type).toBe('text/csv')
      expect(await files[0].text()).toBe('a,b\n1,2')
      expect(out).toEqual({ sent: true, fileName: 'table.csv', bytes: 7, scope: 'same_network' })
    })

    it('maps scope like send_text and sets the MIME by extension', async () => {
      const ctx = makeCtx({ scope: 'global', confirmed: true })
      const tools = await setup(ctx)
      await tools.send_file_from_text.execute({ file_name: 'a.JSON', content: '{}', scope: 'same_network' })
      expect(ctx.uploadFiles.mock.calls[0][1]).toBe('ip')
      expect(ctx.uploadFiles.mock.calls[0][0][0].type).toBe('application/json')
    })

    it('strips path separators and control characters from the name', async () => {
      const ctx = makeCtx()
      const tools = await setup(ctx)
      const out = await tools.send_file_from_text.execute({ file_name: '../etc/pa\\ss\u0001wd.txt', content: 'x' })
      expect(out.fileName).toBe('..etcpasswd.txt')
      expect(ctx.uploadFiles.mock.calls[0][0][0].name).toBe('..etcpasswd.txt')
    })

    it('rejects unsupported extensions', async () => {
      const ctx = makeCtx()
      const tools = await setup(ctx)
      for (const n of ['a.exe', 'a.pdf', 'noext', '.md', 'a.txt.sh']) {
        expect(await tools.send_file_from_text.execute({ file_name: n, content: 'x' })).toEqual({ sent: false, reason: 'unsupported_type' })
      }
      expect(ctx.uploadFiles).not.toHaveBeenCalled()
    })

    it('rejects content over 1 MiB (UTF-8 bytes) but accepts exactly 1 MiB', async () => {
      const ctx = makeCtx()
      const tools = await setup(ctx)
      expect(await tools.send_file_from_text.execute({ file_name: 'a.txt', content: 'a'.repeat(1024 * 1024 + 1) })).toEqual({ sent: false, reason: 'content_too_large' })
      // 한글은 글자당 3바이트
      expect((await tools.send_file_from_text.execute({ file_name: 'a.txt', content: '가'.repeat(400000) })).reason).toBe('content_too_large')
      expect(ctx.uploadFiles).not.toHaveBeenCalled()
      expect((await tools.send_file_from_text.execute({ file_name: 'a.txt', content: 'a'.repeat(1024 * 1024) })).sent).toBe(true)
    })

    it('rejects an empty name after sanitizing, empty content and bad scope', async () => {
      const ctx = makeCtx()
      const tools = await setup(ctx)
      expect(await tools.send_file_from_text.execute({ file_name: '//\\', content: 'x' })).toEqual({ sent: false, reason: 'empty_name' })
      expect((await tools.send_file_from_text.execute({ file_name: '', content: 'x' })).reason).toBe('empty_name')
      expect((await tools.send_file_from_text.execute({ file_name: 'a.txt', content: '' })).sent).toBe(false)
      expect((await tools.send_file_from_text.execute({ file_name: 'a.txt', content: 'x', scope: 'bogus' })).reason).toBe('invalid_scope')
      expect(ctx.uploadFiles).not.toHaveBeenCalled()
    })

    it('everyone + declined confirmation does not upload', async () => {
      const ctx = makeCtx({ ensure: false })
      const tools = await setup(ctx)
      const out = await tools.send_file_from_text.execute({ file_name: 'a.txt', content: 'x', scope: 'everyone' })
      expect(ctx.publicGuard.ensure).toHaveBeenCalledWith('global')
      expect(ctx.uploadFiles).not.toHaveBeenCalled()
      expect(out).toEqual({ sent: false, reason: 'user_declined' })
    })

    it('current scope that is global also asks; confirmed skips the dialog and passes the override', async () => {
      const declined = makeCtx({ scope: 'global', ensure: false })
      const t1 = await setup(declined)
      expect((await t1.send_file_from_text.execute({ file_name: 'a.txt', content: 'x' })).reason).toBe('user_declined')
      expect(declined.uploadFiles).not.toHaveBeenCalled()
      const ok = makeCtx({ confirmed: true })
      const t2 = await setup(ok)
      const out = await t2.send_file_from_text.execute({ file_name: 'a.txt', content: 'x', scope: 'everyone' })
      expect(ok.publicGuard.ensure).not.toHaveBeenCalled()
      expect(ok.uploadFiles.mock.calls[0][1]).toBe('global')
      expect(out.scope).toBe('everyone')
    })

    it('reports not_sent when the upload fails, and keeps description/params short', async () => {
      const ctx = makeCtx({ sent: false })
      const tools = await setup(ctx)
      expect(await tools.send_file_from_text.execute({ file_name: 'a.txt', content: 'x' })).toEqual({ sent: false, reason: 'not_sent' })
      const t = tools.send_file_from_text
      expect(t.description.length).toBeLessThanOrEqual(500)
      for (const p of Object.values(t.inputSchema.properties)) expect((p.description || '').length).toBeLessThanOrEqual(150)
    })
  })
})
