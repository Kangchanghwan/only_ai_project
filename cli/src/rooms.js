/**
 * 저장된 그룹 방 중에서 쓸 방을 고르는 규칙 (순수 함수).
 *  - 방이 하나뿐이고 지정이 없으면 그 방
 *  - 지정은 방 ID(전체·앞부분이 하나로 정해질 때) 또는 이름(대소문자 무시, 정확히 같을 때)
 *  - 여럿인데 지정이 없거나, 지정이 여러 방에 맞거나 어디에도 안 맞으면 오류(목록은 호출한 쪽이 보여 준다)
 */

export class RoomPickError extends Error {
  /** @param {'NO_ROOMS'|'NEED_ROOM'|'NOT_FOUND'|'AMBIGUOUS'} code */
  constructor(code, candidates = []) {
    super(code)
    this.name = 'RoomPickError'
    this.code = code
    this.candidates = candidates
  }
}

const MIN_PREFIX = 4

/** @param {Array<{roomId:string,name?:string}>} rooms @param {string|undefined} query */
export function pickRoom(rooms, query) {
  const list = Array.isArray(rooms) ? rooms : []
  if (list.length === 0) throw new RoomPickError('NO_ROOMS')
  const q = typeof query === 'string' ? query.trim() : ''
  if (!q) {
    if (list.length === 1) return list[0]
    throw new RoomPickError('NEED_ROOM', list)
  }
  const exactId = list.filter((r) => r.roomId === q)
  if (exactId.length === 1) return exactId[0]
  const lower = q.toLowerCase()
  const byName = list.filter((r) => (r.name || '').toLowerCase() === lower)
  if (byName.length === 1) return byName[0]
  if (byName.length > 1) throw new RoomPickError('AMBIGUOUS', byName)
  if (q.length >= MIN_PREFIX) {
    const byPrefix = list.filter((r) => r.roomId.startsWith(q) || r.roomId.replace(/^prv-g-/, '').startsWith(q))
    if (byPrefix.length === 1) return byPrefix[0]
    if (byPrefix.length > 1) throw new RoomPickError('AMBIGUOUS', byPrefix)
  }
  throw new RoomPickError('NOT_FOUND', list)
}
