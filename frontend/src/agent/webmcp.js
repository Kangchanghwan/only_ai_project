// WebMCP(브라우저 에이전트용 사이트 도구) 등록. WebMCP 관련 코드는 이 파일에만 둔다 (API 모양이 바뀌면 여기만 고친다).
// 지원하지 않는 브라우저에서는 아무것도 하지 않고 아무것도 기록하지 않는다. 화면(UI)은 바뀌지 않는다.
import { textBytes, TEXT_QUEUE_MAX_BYTES } from '../composables/items/useTextQueue'
import { isPrivateScope, privateRoomIdOfScope } from '../composables/room/useShareScope'
import { isGroupRoomId } from '../utils/groupRoom'
import { countOtherDevices, countRoomDevices } from '../utils/devices'
import { trackEvent } from '../utils/analytics'

const KEPT_MINUTES = 10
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
    description: "Sends text to the devices in the user's current Clipboard Share room. The text is kept for about 10 minutes.",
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
    out.keptMinutes = KEPT_MINUTES
    return out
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
    for (const tool of [sendTextTool(ctx), getStatusTool(ctx)]) {
      await mc.registerTool(tool)
    }
  } catch { /* 지원하지 않는 환경: 아무 것도 하지 않는다 */ }
}
