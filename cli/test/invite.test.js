// @vitest-environment node
import { parseInviteLink } from '../src/invite.js'
import { buildInviteUrl } from '../../frontend/src/utils/groupInvite.js'
import { newRoomSecret } from '../../frontend/src/utils/pairCrypto.js'
import { b64u } from '../../frontend/src/utils/lockCrypto.js'

const roomId = 'prv-g-0123456789abcdef01234567'
const ticket = `pv1.${roomId}.1999999999.abcDEF_-123`

describe('초대 링크 읽기', () => {
  const secret = newRoomSecret()
  const url = buildInviteUrl('https://www.clipboardapp.org', { roomId, ticket, secret, name: '우리 방' })

  it('웹이 만든 링크를 그대로 읽는다', () => {
    const p = parseInviteLink(url)
    expect(p.roomId).toBe(roomId)
    expect(p.ticket).toBe(ticket)
    expect(b64u(p.secret)).toBe(b64u(secret))
    expect(url).not.toMatch(/[?&#]n=/) // 이름은 짧은 nb로 싣는다
    expect(p.name).toBe('우리 방')
  })

  it('# 뒤 부분만, 앞뒤 공백이 있어도 읽는다', () => {
    const hash = url.slice(url.indexOf('#'))
    expect(parseInviteLink(`  ${hash}\n`)?.roomId).toBe(roomId)
  })

  it('이름이 없어도 된다', () => {
    const p = parseInviteLink(buildInviteUrl('https://x.test', { roomId, ticket, secret }))
    expect(p.name).toBe('')
  })

  it('형식이 틀리면 null', () => {
    expect(parseInviteLink('')).toBeNull()
    expect(parseInviteLink('https://www.clipboardapp.org/')).toBeNull()
    expect(parseInviteLink(url.replace(/k=[^&]+/, 'k=짧음'))).toBeNull()
    // 다른 방의 입장권을 끼워 넣은 링크
    const other = `pv1.prv-g-ffffffffffffffffffffffff.1999999999.sig`
    expect(parseInviteLink(buildInviteUrl('https://x.test', { roomId, ticket: other, secret }))).toBeNull()
    // 1:1 방 ID
    expect(parseInviteLink(buildInviteUrl('https://x.test', { roomId: 'prv-0123456789abcdef01234567', ticket: 'pv1.prv-0123456789abcdef01234567.1.s', secret }))).toBeNull()
  })
})
