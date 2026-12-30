/**
 * 이른 연결: 전체 프로그램(index)을 다 받기 전에 서버 연결부터 시작한다.
 *
 * 느린 회선에서는 전체 프로그램을 받아 화면을 띄운 뒤에야 연결이 시작돼 그만큼 늦었다.
 * 작은 시작 파일(earlyEntry.js)이 먼저 소켓을 만들어 두고, socketService.connect()가 그 소켓을 이어받는다.
 * 이어받기 전에 온 메시지는 순서대로 쌓아 두었다가 듣는 쪽이 준비된 뒤 넘긴다.
 */
import { io } from 'socket.io-client'
import { collectClientHints, getDeviceId, loadIdentity } from '../utils/deviceAuth.js'

export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001'
/** 재연결 설정 (Socket.IO Best Practice) */
export const RECONNECTION_CONFIG = {
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000
}
/** 이 시간 안에 아무도 이어받지 않으면 끊는다 (화면이 뜨지 않은 페이지가 유령 기기로 남지 않게) */
export const EARLY_UNCLAIMED_MS = 20000

/** 이 페이지 로드(탭) 고유 ID. 메모리에만 두어 탭끼리 공유하지 않는다. */
export function createClientId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  } catch { /* 폴백 */ }
  try {
    if (globalThis.crypto?.getRandomValues) {
      const b = globalThis.crypto.getRandomValues(new Uint8Array(16))
      return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
    }
  } catch { /* 폴백 */ }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
}

/**
 * 접속 옵션은 한 곳에서만 정한다 (이른 연결과 일반 연결이 같은 정보를 보낸다).
 * @param {{url?: string, clientId: string, lists: () => object}} o lists: 접속(재접속)할 때마다 부르는 첫 목록 요청
 */
export function openSocket({ url = SOCKET_URL, clientId, lists }) {
  return io(url, {
    transports: ['websocket', 'polling'],
    // 접속(재접속)마다 저장된 정체성과 기기 힌트를 보낸다. 구버전 백엔드는 auth를 무시한다.
    auth: (cb) => {
      collectClientHints()
        .catch(() => ({}))
        .then((hints) => cb({ identity: loadIdentity(), hints, clientId, deviceId: getDeviceId(), roster: 2, lists: lists() }))
    },
    ...RECONNECTION_CONFIG
  })
}

/** 지금 이어받을 수 있는 이른 연결 */
let early = null

/** 방에 접속하지 않는 화면(받기 링크·잠긴 파일 링크)과 프리렌더에서는 미리 연결하지 않는다 */
export function shouldConnectEarly(win = window) {
  const hash = win.__csLockedLink || win.location.hash || ''
  return !win.__PRERENDER__ && !hash.startsWith('#/lk?') && !hash.startsWith('#/download')
}

/** 저장된 공유 범위 (useShareScope와 같은 키). 비공개 방을 보고 있었으면 파일 목록은 미리 받지 않는다 */
function savedLists() {
  try {
    if (localStorage.getItem('share-scope-prv')) return {}
    return { files: localStorage.getItem('share-scope') === 'global' ? 'global' : 'ip' }
  } catch {
    return { files: 'ip' }
  }
}

export function startEarlySocket() {
  if (early) return
  const state = { clientId: createClientId(), startedAt: Date.now(), lists: savedLists, queue: [], failed: false, timer: null, socket: null }
  const socket = openSocket({ clientId: state.clientId, lists: () => state.lists() })
  // 메시지를 붙잡아 둘 자리가 없는 소켓이면 평소처럼 나중에 연결한다
  if (typeof socket.onevent !== 'function') { socket.disconnect(); return }
  socket.onevent = (packet) => { state.queue.push(packet) }
  const fail = () => { state.failed = true }
  socket.on('connect_error', fail)
  socket.on('disconnect', fail)
  state.socket = socket
  state.stopWatching = () => { socket.off('connect_error', fail); socket.off('disconnect', fail) }
  state.timer = setTimeout(() => { if (early === state) { early = null; socket.disconnect() } }, EARLY_UNCLAIMED_MS)
  early = state
}

/**
 * 이른 연결을 이어받는다. 없거나 그 사이 끊겼으면 null (호출한 쪽이 새로 연결한다).
 * @param {() => object} lists 이제부터 재접속할 때 쓸 첫 목록 요청
 * @returns {{socket: any, clientId: string, startedAt: number, replay: () => void}|null}
 *   replay: 리스너를 모두 붙인 뒤 부른다. 이미 지나간 connect와 쌓인 메시지를 원래 순서대로 넘긴다
 */
export function takeEarlySocket(lists) {
  const state = early
  if (!state) return null
  early = null
  clearTimeout(state.timer)
  state.stopWatching()
  const { socket, queue } = state
  if (state.failed) { socket.disconnect(); return null }
  state.lists = lists

  const deliver = (packet) => Object.getPrototypeOf(socket).onevent.call(socket, packet)
  const drain = () => {
    while (queue.length) deliver(queue.shift())
    delete socket.onevent
  }
  const replay = () => {
    if (socket.connected) for (const fn of socket.listeners('connect')) fn()
    // 등록(registered)까지만 바로 넘긴다. 나머지는 등록 처리로 듣는 쪽이 준비된 다음 차례에 넘긴다
    // (평소에도 메시지는 하나씩 따로 도착한다)
    const at = queue.findIndex((p) => p?.data?.[0] === 'registered')
    if (at < 0) return drain()
    for (let i = 0; i <= at; i++) deliver(queue.shift())
    setTimeout(drain, 0)
  }
  return { socket, clientId: state.clientId, startedAt: state.startedAt, replay }
}
