// WebMCP(브라우저 에이전트용 사이트 도구) 등록. WebMCP 관련 코드는 이 파일에만 둔다 (API 모양이 바뀌면 여기만 고친다).
// 지원하지 않는 브라우저에서는 아무것도 하지 않고 아무것도 기록하지 않는다. 화면(UI)은 바뀌지 않는다.
import { textBytes, TEXT_QUEUE_MAX_BYTES } from '../composables/items/useTextQueue'
import { isPrivateScope, privateRoomIdOfScope } from '../composables/room/useShareScope'
import { isGroupRoomId } from '../utils/groupRoom'
import { countOtherDevices, countRoomDevices } from '../utils/devices'
import { trackEvent } from '../utils/analytics'

// 서버가 텍스트를 보관하는 최대 시간(분). backend utils/textQueue.ts 의 ttlFor 와 같아야 한다
const KEPT_MINUTES = { everyone: 10, same_network: 1440, private: 1440, group: 1440 }
// 도구가 쓰는 범위 이름 → 앱의 실제 범위 id ('current'는 덮어쓰지 않고 현재 범위를 그대로 쓴다)
export const SCOPE_MAP = { same_network: 'ip', everyone: 'global' }

/** 앱 범위 id → 도구에 알려 주는 방 종류 */
function roomTypeOf(scope) {
  if (scope === 'ip') return 'same_network'
  if (scope === 'global') return 'everyone'
  if (isPrivateScope(scope)) return isGroupRoomId(privateRoomIdOfScope(scope)) ? 'group' : 'private'
  return 'unknown'
}

function safeTrack(name, params) {
  try { trackEvent(name, params) } catch { /* 분석 실패는 무시 */ }
}

function deviceList(ctx, scope) {
  const ds = ctx.devicesStore
  return ds.devicesForScope(scope)
}

function sendTextTool(ctx) {
  return {
    name: 'send_text',
    description: "Sends text to the devices in the user's current Clipboard Share room. The text is kept for 1 day in a 1:1 room, until 10 minutes after every device leaves on the same network (at most 1 day), and for 10 minutes in Everyone.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: {
        text: { type: 'string', minLength: 1, maxLength: TEXT_QUEUE_MAX_BYTES },
        scope: {
          type: 'string',
          enum: ['current', 'same_network', 'everyone'],
          description: "Where to send: 'current' (default) is the room the user has open, 'same_network' is devices on the same network, 'everyone' is the public room. Sending to 'everyone' always asks the user to confirm first."
        }
      }
    },
    annotations: { readOnlyHint: false },
    async execute(input) {
      let ok = false
      try {
        const out = await run(input)
        ok = out.sent === true
        return out
      } catch {
        return { sent: false, reason: 'failed' }
      } finally {
        safeTrack('webmcp_tool_call', { tool: 'send_text', ok })
      }
    }
  }

  async function run(input) {
    const text = input?.text
    if (typeof text !== 'string' || !text.trim()) return { sent: false, reason: 'empty_text' }
    if (textBytes(text) > TEXT_QUEUE_MAX_BYTES) return { sent: false, reason: 'text_too_long' }
    const scopeName = input?.scope ?? 'current'
    if (scopeName !== 'current' && !(scopeName in SCOPE_MAP)) return { sent: false, reason: 'invalid_scope' }
    if (!ctx.roomManager.roomIds.value.length) return { sent: false, reason: 'not_connected' }

    const override = scopeName === 'current' ? undefined : SCOPE_MAP[scopeName]
    const target = override || ctx.shareScope.scope.value
    // 전체 공유는 override를 주면 handleAddText가 확인창을 건너뛴다. 도구는 그걸 쓰지 않고 사람의 확인을 먼저 받는다
    if (target === 'global' && !ctx.publicGuard.isConfirmed()) {
      if (!(await ctx.publicGuard.ensure('global'))) return { sent: false, reason: 'user_declined' }
    }
    const sent = await ctx.handleAddText(text, override)
    if (!sent) return { sent: false, reason: 'not_sent' }
    const out = { sent: true, scope: scopeName === 'current' ? roomTypeOf(target) : scopeName }
    try {
      const n = countOtherDevices(deviceList(ctx, target), ctx.devicesStore.mySocketId, ctx.devicesStore.myIdentity)
      if (Number.isFinite(n)) out.devices = n
    } catch { /* 기기 수를 못 구하면 생략 */ }
    const kept = KEPT_MINUTES[roomTypeOf(target)]
    if (kept) out.keptMinutes = kept
    // 같은 네트워크는 기기가 모두 나가면 하루를 채우지 않고 10분 뒤 지워진다
    if (target === 'ip') out.deletedMinutesAfterEveryoneLeaves = 10
    return out
  }
}

// 텍스트 형식 파일만 보낸다 (확장자 → MIME)
const FILE_MIME = {
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values',
  json: 'application/json', html: 'text/html', css: 'text/css', js: 'text/javascript',
  ts: 'text/plain', py: 'text/plain', java: 'text/plain', c: 'text/plain', cpp: 'text/plain', h: 'text/plain',
  xml: 'application/xml', yaml: 'application/yaml', yml: 'application/yaml', sql: 'text/plain', log: 'text/plain'
}
export const FILE_CONTENT_MAX_BYTES = 1024 * 1024
const FILE_NAME_MAX = 120

/** 경로 구분자와 제어 문자를 지운 파일 이름 */
function sanitizeFileName(raw) {
  // eslint-disable-next-line no-control-regex
  return String(raw ?? '').replace(/[\\/\u0000-\u001f\u007f]/g, '').trim()
}

function sendFileFromTextTool(ctx) {
  return {
    name: 'send_file_from_text',
    description: "Sends content you wrote (notes, a table as CSV, code, markdown) as a file to the devices in the user's current Clipboard Share room. Only text-based files are supported: txt, md, csv, tsv, json, html, css, js, ts, py, java, c, cpp, h, xml, yaml, yml, sql, log. Up to 1 MiB.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['file_name', 'content'],
      properties: {
        file_name: { type: 'string', minLength: 1, maxLength: FILE_NAME_MAX, description: "File name with a text extension, for example 'notes.md' or 'table.csv'." },
        content: { type: 'string', minLength: 1, description: 'The full text of the file (up to 1 MiB).' },
        scope: {
          type: 'string',
          enum: ['current', 'same_network', 'everyone'],
          description: "'current' (default) is the open room, 'same_network' is the same network, 'everyone' is the public room (the user confirms first)."
        }
      }
    },
    annotations: { readOnlyHint: false },
    async execute(input) {
      let ok = false
      try {
        const out = await run(input)
        ok = out.sent === true
        return out
      } catch {
        return { sent: false, reason: 'failed' }
      } finally {
        safeTrack('webmcp_tool_call', { tool: 'send_file_from_text', ok })
      }
    }
  }

  async function run(input) {
    const content = input?.content
    if (typeof content !== 'string' || !content) return { sent: false, reason: 'empty_content' }
    const name = sanitizeFileName(input?.file_name)
    if (!name) return { sent: false, reason: 'empty_name' }
    if (name.length > FILE_NAME_MAX) return { sent: false, reason: 'name_too_long' }
    const dot = name.lastIndexOf('.')
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
    if (!Object.prototype.hasOwnProperty.call(FILE_MIME, ext)) return { sent: false, reason: 'unsupported_type' }
    const bytes = new TextEncoder().encode(content).length
    if (bytes > FILE_CONTENT_MAX_BYTES) return { sent: false, reason: 'content_too_large' }
    const scopeName = input?.scope ?? 'current'
    if (scopeName !== 'current' && !(scopeName in SCOPE_MAP)) return { sent: false, reason: 'invalid_scope' }
    if (!ctx.roomManager.roomIds.value.length) return { sent: false, reason: 'not_connected' }

    const override = scopeName === 'current' ? undefined : SCOPE_MAP[scopeName]
    const target = override || ctx.shareScope.scope.value
    // 전체 공유는 override를 주면 uploadFiles가 확인창을 건너뛴다. 도구는 그걸 쓰지 않고 사람의 확인을 먼저 받는다
    if (target === 'global' && !ctx.publicGuard.isConfirmed()) {
      if (!(await ctx.publicGuard.ensure('global'))) return { sent: false, reason: 'user_declined' }
    }
    const file = new File([content], name, { type: FILE_MIME[ext] })
    const sent = await ctx.uploadFiles([file], override)
    if (!sent) return { sent: false, reason: 'not_sent' }
    return { sent: true, fileName: name, bytes, scope: scopeName === 'current' ? roomTypeOf(target) : scopeName }
  }
}

function getStatusTool(ctx) {
  return {
    name: 'get_status',
    description: 'Returns the type of the current Clipboard Share room, how many devices are connected, and whether the room is locked. No names or contents.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    annotations: { readOnlyHint: true },
    async execute() {
      safeTrack('webmcp_tool_call', { tool: 'get_status' })
      try {
        const scope = ctx.shareScope.scope.value
        const ds = ctx.devicesStore
        const connectedDevices = countRoomDevices(deviceList(ctx, scope), ds.mySocketId, ds.myIdentity)
        const locked = !isPrivateScope(scope) && !!ctx.lockState.getLock(scope)
        return { roomType: roomTypeOf(scope), connectedDevices, locked }
      } catch {
        return { roomType: 'unknown', connectedDevices: 0, locked: false }
      }
    }
  }
}

/** 앱 컨텍스트가 준비된 뒤 한 번 부른다. 지원하지 않거나 어떤 오류가 나도 조용히 끝난다 */
export async function registerAgentTools(ctx) {
  try {
    const mc = typeof document !== 'undefined' ? document.modelContext : undefined
    if (typeof mc?.registerTool !== 'function') return
    for (const tool of [sendTextTool(ctx), sendFileFromTextTool(ctx), getStatusTool(ctx)]) {
      await mc.registerTool(tool)
    }
  } catch { /* 지원하지 않는 환경: 아무 것도 하지 않는다 */ }
}
