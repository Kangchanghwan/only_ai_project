// 구조 정리 전 기준선: 비밀번호로 잠금을 켠 뒤의 상태와 풀린 열쇠가 이번 접속 동안 유지되는 방식.
import { describe, it, expect, beforeEach } from 'vitest'
import { useLockState } from '../composables/items/useLockState.js'

const L = useLockState()
beforeEach(() => L.resetLockState())

describe('기준선: useLockState', () => {
  it('비밀번호로 잠금을 켜면 범위가 잠긴 상태가 되고 열쇠가 keyring 에 남는다', async () => {
    expect(L.isLocked('ip')).toBe(false)
    const lock = await L.setLock('ip', 'pw1234')
    expect(L.isLocked('ip')).toBe(true)
    expect(L.scopes.ip.salt).toBe(lock.salt)
    expect(L.getLock('ip').encKey).toBeTruthy()
    expect(L.keyFor(lock.salt)?.verifier).toBe(lock.verifier)
    expect(L.isLocked('global')).toBe(false)
  })
  it('한 번 풀린 열쇠(salt)는 잠금을 꺼도 이번 접속 동안 남아 다시 묻지 않는다', async () => {
    const lock = await L.setLock('ip', 'pw1234')
    L.clearLock('ip')
    expect(L.isLocked('ip')).toBe(false)
    expect(L.keyFor(lock.salt)).toBeTruthy()
  })
  it('다른 기기가 보낸 열쇠도 rememberKey 로 한 번 기억하면 유지된다 / 이름·삭제 키도 방+id 로 유지', () => {
    L.rememberKey('saltX', 'k', 'v')
    expect(L.keyFor('saltX')).toEqual({ encKey: 'k', verifier: 'v' })
    L.rememberName('r1', 'id1', '비밀.pdf')
    expect(L.nameFor('r1', 'id1')).toBe('비밀.pdf')
    expect(L.nameFor('r2', 'id1')).toBeNull()
  })
  it('너무 짧은 비밀번호는 거절하고 잠기지 않는다', async () => {
    await expect(L.setLock('ip', 'ab')).rejects.toMatchObject({ code: 'LOCK_PASSWORD_SHORT' })
    expect(L.isLocked('ip')).toBe(false)
  })
})
