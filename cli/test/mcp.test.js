// @vitest-environment node
import { PassThrough } from 'node:stream'
import { createMcpServer, TOOLS, NO_ROOM_TEXT, toArgv, PROTOCOL_VERSION } from '../src/mcp.js'

const mk = (run, hasRooms = () => true) => createMcpServer({ run, hasRooms, env: {} })
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params })

describe('MCP stdio 서버', () => {
  it('initialize 는 protocolVersion 2025-06-18 과 tools 능력을 돌려준다', async () => {
    const r = await mk(async () => 0).handle(rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }))
    expect(r.id).toBe(1)
    expect(r.result.protocolVersion).toBe(PROTOCOL_VERSION)
    expect(r.result.capabilities.tools).toBeDefined()
    expect(r.result.serverInfo.name).toBe('clipshare')
  })
  it('알림은 응답이 없고, tools/list 는 다섯 도구', async () => {
    const s = mk(async () => 0)
    expect(await s.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    const r = await s.handle(rpc(2, 'tools/list'))
    expect(r.result.tools.map((t) => t.name)).toEqual(['send_file', 'send_text', 'list_files', 'get_file', 'list_rooms'])
    expect(TOOLS.every((t) => t.inputSchema.type === 'object')).toBe(true)
  })
  it('알 수 없는 메서드는 -32601, 깨진 JSON 은 -32700, 잘못된 요청은 -32600', async () => {
    const s = mk(async () => 0)
    expect((await s.handle(rpc(3, 'nope'))).error.code).toBe(-32601)
    expect((await s.handleLine('{bad')).error.code).toBe(-32700)
    expect((await s.handle({ id: 4 })).error.code).toBe(-32600)
    expect((await s.handle(rpc(5, 'tools/call', { name: 'zzz' }))).error.code).toBe(-32602)
  })
  it('tools/call 은 기존 CLI(run)를 --json 인자로 부르고 출력을 텍스트로 돌려준다', async () => {
    const calls = []
    const run = async (argv, io) => { calls.push(argv); io.out('[{"name":"a.txt"}]'); return 0 }
    const r = await mk(run).handle(rpc(6, 'tools/call', { name: 'list_files', arguments: { room: '집' } }))
    expect(calls[0]).toEqual(['ls', '--json', '--room', '집'])
    expect(r.result.isError).toBe(false)
    expect(r.result.content[0].text).toBe('[{"name":"a.txt"}]')
  })
  it('실패 코드는 isError 와 stderr 문구로', async () => {
    const r = await mk(async (_a, io) => { io.err('boom'); return 1 }).handle(rpc(7, 'tools/call', { name: 'send_text', arguments: { text: '-x' } }))
    expect(r.result.isError).toBe(true)
    expect(r.result.content[0].text).toBe('boom')
  })
  it('방이 없으면 join-code 안내를 결과 텍스트로 (list_rooms 는 예외)', async () => {
    let n = 0
    const s = mk(async (_a, io) => { n++; io.out('[]'); return 0 }, () => false)
    const r = await s.handle(rpc(8, 'tools/call', { name: 'send_text', arguments: { text: 'hi' } }))
    expect(r.result.isError).toBe(true)
    expect(r.result.content[0].text).toBe(NO_ROOM_TEXT)
    expect(r.result.content[0].text).toContain('clipshare join-code')
    expect(n).toBe(0)
    expect((await s.handle(rpc(9, 'tools/call', { name: 'list_rooms' }))).result.isError).toBe(false)
  })
  it('인자 변환: 옵션을 -- 앞에 두어 -로 시작하는 값도 안전하다', () => {
    expect(toArgv('send_file', { path: '/tmp/-a.txt', room: 'r' })).toEqual(['send', '--json', '--room', 'r', '--', '/tmp/-a.txt'])
    expect(toArgv('get_file', { id: 'X', dest: '/d' })).toEqual(['get', '--json', '--output', '/d', '--', 'X'])
    expect(() => toArgv('get_file', {})).toThrow()
    expect(toArgv('list_rooms', {})).toEqual(['rooms', '--json'])
  })
  it('serve: 줄 단위로 읽고 stdout 에는 JSON-RPC 한 줄씩만 쓴다', async () => {
    const input = new PassThrough()
    const lines = []
    const done = mk(async () => 0).serve(input, { write: (s) => lines.push(s) })
    input.write(`${JSON.stringify(rpc(1, 'ping'))}\n${JSON.stringify(rpc(2, 'tools/list'))}\nnot json\n`)
    input.end()
    await done
    const parsed = lines.map((l) => { expect(l.endsWith('\n')).toBe(true); return JSON.parse(l) })
    expect(parsed.map((p) => p.id).sort()).toEqual([1, 2, null].sort())
    expect(parsed.every((p) => p.jsonrpc === '2.0')).toBe(true)
  })
})
