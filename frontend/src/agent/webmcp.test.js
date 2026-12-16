import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { registerAgentTools } from './webmcp'

function makeCtx({ scope = 'ip', confirmed = false, ensure = true, sent = true } = {}) {
  return {
    roomManager: { roomIds: { value: ['r1'] } },
    shareScope: { scope: { value: scope } },
    publicGuard: { isConfirmed: vi.fn(() => confirmed), ensure: vi.fn(async () => ensure) },
    handleAddText: vi.fn(async () => sent),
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

  it('(a) registers exactly send_text and get_status', async () => {
    const tools = await setup(makeCtx())
    expect(Object.keys(tools).sort()).toEqual(['get_status', 'send_text'])
    expect(document.modelContext.registerTool).toHaveBeenCalledTimes(2)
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
    expect(out).toEqual({ sent: true, scope: 'same_network', devices: 1, keptMinutes: 10 })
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
})
