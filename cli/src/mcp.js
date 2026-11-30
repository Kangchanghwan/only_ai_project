/**
 * clipshare mcp: 표준 MCP(stdio, JSON-RPC 2.0) 서버. 외부 SDK 없이 직접 구현한다.
 * stdout 은 JSON-RPC 전용(줄 단위 JSON), 로그는 stderr.
 * 도구는 기존 CLI 명령(send/text/ls/get/rooms)을 --json 으로 불러 그대로 재사용한다. `run(argv, io)` 가 그 전송 함수이고, 시험에서는 가짜로 바꿔 끼운다.
 */
import { Config, configDirOf } from './config.js'
import { VERSION } from './ua.js'

export const PROTOCOL_VERSION = '2025-06-18'
export const NO_ROOM_TEXT = 'No saved room. Open the web invite screen, take the code from its Linux terminal tab, and run `clipshare join-code <code>` first. (웹 초대 화면 터미널 탭의 코드로 `clipshare join-code` 를 먼저 실행하세요.)'

const roomProp = { type: 'string', description: 'Room name or id. Optional when only one room is saved.' }
export const TOOLS = [
  { name: 'send_file', description: 'Send a local file to a Clipboard Share room (end-to-end encrypted).',
    inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Absolute or relative path of the file' }, room: roomProp }, required: ['path'] } },
  { name: 'send_text', description: 'Send a text snippet to a Clipboard Share room.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' }, room: roomProp }, required: ['text'] } },
  { name: 'list_files', description: 'List files in a Clipboard Share room.',
    inputSchema: { type: 'object', properties: { room: roomProp } } },
  { name: 'get_file', description: 'Download a file from a room into a folder.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'File name, list number or id (from list_files)' }, id: { type: 'string', description: 'File id (alternative to name)' }, dest: { type: 'string', description: 'Destination folder (default: current folder)' }, room: roomProp }, required: [] } },
  { name: 'list_rooms', description: 'List the rooms saved on this machine.',
    inputSchema: { type: 'object', properties: {} } }
]

const str = (v) => (typeof v === 'string' && v.trim() ? v : '')

/** 도구 호출 → CLI 인자. 잘못된 입력은 Error(text) */
export function toArgv(name, a = {}) {
  const room = str(a.room) ? ['--room', a.room] : []
  if (name === 'send_file') { if (!str(a.path)) throw new Error('path is required'); return ['send', '--json', ...room, '--', a.path] }
  if (name === 'send_text') { if (!str(a.text)) throw new Error('text is required'); return ['text', '--json', ...room, '--', a.text] }
  if (name === 'list_files') return ['ls', '--json', ...room]
  if (name === 'get_file') {
    const sel = str(a.name) || str(a.id)
    if (!sel) throw new Error('name or id is required')
    return ['get', '--json', ...room, ...(str(a.dest) ? ['--output', a.dest] : []), '--', sel]
  }
  if (name === 'list_rooms') return ['rooms', '--json']
  return null
}

/**
 * @param {{ run: (argv:string[], io:{out:Function,err:Function})=>Promise<number>, env?:object, input?:any, output?:{write:Function}, log?:Function, hasRooms?:()=>boolean }} o
 */
export function createMcpServer({ run, env = process.env, hasRooms, log = () => {} }) {
  const anyRoom = hasRooms || (() => new Config(configDirOf(env)).rooms.length > 0)

  async function callTool(name, args) {
    let argv
    try { argv = toArgv(name, args) } catch (e) { return { content: [{ type: 'text', text: e.message }], isError: true } }
    if (!argv) return null
    if (name !== 'list_rooms' && !anyRoom()) return { content: [{ type: 'text', text: NO_ROOM_TEXT }], isError: true }
    const out = []
    const err = []
    let code = 1
    try { code = await run(argv, { out: (s) => out.push(String(s)), err: (s) => err.push(String(s)) }) } catch (e) { err.push(e?.message || String(e)) }
    const text = [out.join('\n'), err.join('\n')].filter(Boolean).join('\n') || (code === 0 ? 'ok' : 'failed')
    return { content: [{ type: 'text', text }], isError: code !== 0 }
  }

  /** 요청 하나 → 응답 객체(알림이면 null) */
  async function handle(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id: msg && msg.id !== undefined ? msg.id : null, error: { code: -32600, message: 'Invalid Request' } }
    }
    const isNote = msg.id === undefined
    const reply = (result) => (isNote ? null : { jsonrpc: '2.0', id: msg.id, result })
    const fail = (code, message) => (isNote ? null : { jsonrpc: '2.0', id: msg.id, error: { code, message } })
    switch (msg.method) {
      case 'initialize':
        return reply({ protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: 'clipshare', version: VERSION } })
      case 'ping': return reply({})
      case 'tools/list': return reply({ tools: TOOLS })
      case 'tools/call': {
        const p = msg.params || {}
        if (typeof p.name !== 'string' || !TOOLS.some((t) => t.name === p.name)) return fail(-32602, `Unknown tool: ${p.name}`)
        return reply(await callTool(p.name, p.arguments || {}))
      }
      default:
        if (isNote) return null
        return fail(-32601, `Method not found: ${msg.method}`)
    }
  }

  async function handleLine(line) {
    if (!line.trim()) return null
    let msg
    try { msg = JSON.parse(line) } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } } }
    try { return await handle(msg) } catch (e) {
      log(`internal error: ${e?.message || e}`)
      return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32603, message: 'Internal error' } }
    }
  }

  /** 입력 스트림을 줄 단위로 읽어 응답을 output 에 쓴다. 입력이 끝나면 진행 중인 요청을 마치고 돌아온다 */
  async function serve(input, output) {
    let buf = ''
    const pending = new Set()
    const dispatch = (line) => {
      const p = handleLine(line).then((res) => { if (res) output.write(`${JSON.stringify(res)}\n`) }).finally(() => pending.delete(p))
      pending.add(p)
    }
    input.setEncoding?.('utf8')
    for await (const chunk of input) {
      buf += chunk
      let i
      while ((i = buf.indexOf('\n')) >= 0) { dispatch(buf.slice(0, i)); buf = buf.slice(i + 1) }
    }
    if (buf.trim()) dispatch(buf)
    await Promise.all(pending)
  }

  return { handle, handleLine, serve }
}

export async function runMcp({ run, env = process.env, input = process.stdin, output = process.stdout, err = (s) => console.error(s) }) {
  err(`clipshare mcp ${VERSION}: stdio server ready`)
  await createMcpServer({ run, env, log: err }).serve(input, output)
  return 0
}
