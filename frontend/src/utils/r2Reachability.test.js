import { describe, it, expect, beforeEach } from 'vitest'
import { isR2DirectBlocked, markR2DirectBlocked, resetR2DirectBlocked, isProxyPartUrl } from './r2Reachability.js'

describe('r2Reachability', () => {
  beforeEach(() => resetR2DirectBlocked())

  it('기본은 직접 접속 가능, mark 후 세션 동안 유지', () => {
    expect(isR2DirectBlocked()).toBe(false)
    markR2DirectBlocked()
    expect(isR2DirectBlocked()).toBe(true)
    expect(sessionStorage.getItem('r2DirectBlocked')).toBe('1')
  })

  it('sessionStorage 값이 있으면(새로고침 후) 차단 상태로 읽는다', () => {
    sessionStorage.setItem('r2DirectBlocked', '1')
    expect(isR2DirectBlocked()).toBe(true)
  })

  it('프록시 파트 URL 판별', () => {
    expect(isProxyPartUrl('https://api.x/api/r2/multipart/part?roomId=a')).toBe(true)
    expect(isProxyPartUrl('https://api.x/api/r2/locked/multipart/part?roomId=a')).toBe(true)
    expect(isProxyPartUrl('https://acc.r2.cloudflarestorage.com/room/f?X-Amz=1')).toBe(false)
  })
})
