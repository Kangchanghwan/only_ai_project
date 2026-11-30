// @vitest-environment node
import { pickRoom, RoomPickError } from '../src/rooms.js'

const A = { roomId: 'prv-g-aaaa1111aaaa1111aaaa1111', name: '집' }
const B = { roomId: 'prv-g-bbbb2222bbbb2222bbbb2222', name: '회사' }
const C = { roomId: 'prv-g-aaaa9999aaaa9999aaaa9999', name: 'Work' }
const code = (fn) => { try { fn(); return null } catch (e) { return e instanceof RoomPickError ? e.code : 'other' } }

describe('방 선택 규칙', () => {
  it('저장된 방이 없으면 NO_ROOMS', () => {
    expect(code(() => pickRoom([], undefined))).toBe('NO_ROOMS')
    expect(code(() => pickRoom([], '집'))).toBe('NO_ROOMS')
  })
  it('방이 하나면 지정 없이 그 방', () => {
    expect(pickRoom([A], undefined)).toBe(A)
    expect(pickRoom([A], '  ')).toBe(A)
  })
  it('방이 여럿이고 지정이 없으면 NEED_ROOM (목록을 돌려준다)', () => {
    try { pickRoom([A, B], undefined) } catch (e) { expect(e.code).toBe('NEED_ROOM'); expect(e.candidates).toEqual([A, B]) }
  })
  it('이름은 대소문자 무시로 정확히 같을 때, ID 는 전체 또는 유일한 앞부분', () => {
    expect(pickRoom([A, B, C], '회사')).toBe(B)
    expect(pickRoom([A, B, C], 'work')).toBe(C)
    expect(pickRoom([A, B, C], A.roomId)).toBe(A)
    expect(pickRoom([A, B, C], 'bbbb2222')).toBe(B)
    expect(pickRoom([A, B, C], 'prv-g-bbbb')).toBe(B)
  })
  it('앞부분이 여러 방에 맞으면 AMBIGUOUS, 없으면 NOT_FOUND, 너무 짧은 앞부분은 쓰지 않는다', () => {
    expect(code(() => pickRoom([A, B, C], 'aaaa'))).toBe('AMBIGUOUS')
    expect(code(() => pickRoom([A, B, C], '없는방'))).toBe('NOT_FOUND')
    expect(code(() => pickRoom([A, B, C], 'bb'))).toBe('NOT_FOUND')
  })
  it('같은 이름이 둘이면 AMBIGUOUS', () => {
    expect(code(() => pickRoom([A, { ...B, name: '집' }], '집'))).toBe('AMBIGUOUS')
  })
})
