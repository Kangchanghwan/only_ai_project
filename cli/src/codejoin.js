/**
 * `clipshare join-code <코드>`: 웹이 보여 주는 숫자 코드(그림 코드와 같은 경로)로 방에 들어간다.
 * 상태 기계는 웹과 같은 createCodeJoiner(SPAKE2)를 쓴다. 방 비밀은 PAKE 로만 오고 서버는 보지 못한다.
 */
import { createCodeJoiner } from '../../frontend/src/services/codeJoin.js'

/** Session 의 소켓을 웹 코드 어댑터 모양으로 */
export function codeAdapter(session) {
  return {
    emit: (event, payload) => session.emitAck(event, payload),
    on: (event, fn) => session.socket.on(event, fn),
    off: (event, fn) => session.socket.off(event, fn)
  }
}

/**
 * @returns {Promise<{status:string, payload?:object, warn?:boolean, retryAfterSec?:number}>}
 * onWaiting: 호스트 확인이 끝나 웹 승인을 기다리기 시작할 때 한 번
 */
export async function joinWithCode({ session, code, timeoutMs, onWaiting }) {
  const joiner = createCodeJoiner({ socket: codeAdapter(session), ...(timeoutMs ? { timeoutMs } : {}) })
  let told = false
  const poll = setInterval(() => {
    if (!told && joiner.status.value === 'waiting') { told = true; onWaiting?.() }
  }, 50)
  try {
    const res = await joiner.join(code)
    if (!told && res.status === 'joined') onWaiting?.()
    return res
  } finally { clearInterval(poll) }
}
