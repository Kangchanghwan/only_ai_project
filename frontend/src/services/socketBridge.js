import { arrivalCount } from '../stores/unread'

/**
 * 소켓 메시지 진입점 한 곳. socket.onMessage 를 한 번만 구독해
 *  1) 객체가 아닌 것을 버리고,
 *  2) 방과 상관없는 종류('private-left', 'folder-status')는 방 검사 전에 먼저 넘기고,
 *  3) 내가 들어간 방(isMyRoom)이 아닌 메시지는 버리고,
 *  4) 새 텍스트·파일을 새 항목 저장소(unread)에 센 뒤(내 전송 제외, 파일은 files.length),
 *  5) 종류별 처리 함수(handlers[type], 없으면 handlers.default)로 넘긴다.
 * 화면 알림·목록 갱신 같은 부수 효과는 넘겨받은 handlers 가 한다 (App.vue).
 *
 * @param {object} deps
 * @param {{ onMessage: Function, mySocketId?: { value?: string } }} deps.socket
 * @param {(roomId: string) => boolean} deps.isMyRoom
 * @param {{ bump: (roomId: string, n: number) => void }} deps.unread
 * @param {Record<string, (message: object) => void>} deps.handlers
 * @param {string[]} [deps.beforeRoomCheck] 방 검사 전에 처리할 종류
 * @returns {() => void} 구독 해제
 */
export function attachSocketBridge({ socket, isMyRoom, unread, handlers, beforeRoomCheck = ['private-left', 'folder-status'] }) {
  return socket.onMessage((message) => {
    if (!message || typeof message !== 'object') return
    const run = (m) => (handlers[m.type] || handlers.default)?.(m)
    if (beforeRoomCheck.includes(message.type)) { run(message); return }
    if (!isMyRoom(message.roomId)) return
    const n = arrivalCount(message, socket.mySocketId?.value)
    if (n > 0) unread.bump(message.roomId, n)
    run(message)
  })
}

// ── 메시지 말고 연결·방 변화 구독도 이 파일 한 곳에서 한다 ──
/** 재연결 성공 ({ recovered }). 해제 함수를 돌려준다 */
export const subscribeReconnected = (socket, fn) => socket.onReconnected(fn)
/** 복구된 연결에서 같은 네트워크 방이 바뀜 (와이파이 전환 등). 없는 소켓이면 undefined */
export const subscribeIpRoomChanged = (socket, fn) => socket.onIpRoomChanged?.(fn)
/** 인원수 갱신 구독 (useSocket 이 usersInRoom 을 맞춘다). 화면 동작은 없고, 해제 함수를 돌려준다 */
export const subscribeUserLeft = (socket) => socket.onUserLeft(() => {})
/** 내가 보낸 파일을 다른 기기가 받음 ({ roomId, fileNames, from }) */
export const subscribeFileReceived = (socketService, fn) => socketService.onPair?.('file-received', fn)
/** 서버가 보낸 방 이름 변경 ({ roomId, name }) */
export const subscribeRoomName = (socketService, fn) => socketService.onPair?.('room-name', (p) => { if (p && typeof p.roomId === 'string') fn(p.roomId, p.name) })
