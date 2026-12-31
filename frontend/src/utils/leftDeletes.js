/**
 * 실행 취소를 기다리던 글 삭제를 이 기기에 적어 둔다.
 *
 * 기다리는 5초 안에 창을 닫으면 떠나면서 삭제를 보내지만, 연결이 나쁘면 닿지 않을 수 있다.
 * 그때 다음에 열었을 때 마저 지우기 위한 기록이다. 글 내용은 적지 않고 글 id와 방 id만 적는다.
 */
const KEY = 'cs_left_text_deletes'
/** 서버 보관 상한(1일)이 지나면 지울 글도 없다 */
const MAX_AGE_MS = 24 * 60 * 60 * 1000

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    const now = Date.now()
    return Array.isArray(list)
      ? list.filter((x) => x && typeof x.id === 'string' && typeof x.roomId === 'string' && now - x.at < MAX_AGE_MS)
      : []
  } catch { return [] }
}

function write(list) {
  try {
    if (list.length > 0) localStorage.setItem(KEY, JSON.stringify(list))
    else localStorage.removeItem(KEY)
  } catch { /* 저장하지 못해도 떠날 때 보내는 삭제는 그대로 나간다 */ }
}

/** 떠날 때: 지우던 글들을 적는다 */
export function rememberLeftDeletes(targets) {
  const at = Date.now()
  const ids = new Set(targets.map((x) => x.id))
  write([...read().filter((x) => !ids.has(x.id)), ...targets.map(({ id, roomId }) => ({ id, roomId, at }))])
}

/** 다시 열었을 때: 아직 마저 지우지 못한 글들 */
export const leftDeletes = () => read()

/** 처리가 끝난 글들을 기록에서 뺀다 */
export function forgetLeftDeletes(ids) {
  const done = new Set(ids)
  write(read().filter((x) => !done.has(x.id)))
}
