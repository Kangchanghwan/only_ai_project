/**
 * 초대 링크 읽기. 웹 링크(`https://…/#/pv?r=&t=&k=&n=`)나 `#/pv?…` 부분만 줘도 된다.
 * 형식 검사는 웹과 같은 parseInvite 가 한다 (방 ID·입장권 방 일치·방 비밀 32바이트).
 */
import { parseInvite } from '../../frontend/src/utils/groupInvite.js'

/** @returns {{roomId:string, ticket:string, secret:Uint8Array, name:string}|null} */
export function parseInviteLink(link) {
  if (typeof link !== 'string') return null
  const s = link.trim()
  const i = s.indexOf('#')
  return parseInvite(i >= 0 ? s.slice(i) : s)
}
