/**
 * e2e-code.mjs 가 번들해서 쓰는 "웹 호스트 역할" 스크립트: 웹 초대 화면의 터미널 탭이 하는 일(createCodeHost)을 그대로 한다.
 * 사용: node host.mjs <approve|decline|ignore|renew>   (XDG_CONFIG_HOME 의 첫 방, CLIPSHARE_SERVER)
 * 표준출력에 한 줄 JSON: {event:'code', digits} / {event:'decided', accept} / {event:'code2', digits}
 */
import { Config, configDirOf } from '../src/config.js'
import { Session } from '../src/net.js'
import { codeAdapter } from '../src/codejoin.js'
import { createCodeHost } from '../../frontend/src/services/codeJoin.js'
import { codeToDigits } from '../../frontend/src/utils/codeCore.js'
import { fromB64u } from '../../frontend/src/utils/lockCrypto.js'

const mode = process.argv[2] || 'approve'
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`)
const config = new Config(configDirOf(process.env))
const room = config.rooms[0]
const session = new Session({ server: process.env.CLIPSHARE_SERVER, config, lang: 'en' })
await session.connect([room])
const host = createCodeHost({
  socket: codeAdapter(session),
  roomId: room.roomId,
  roomName: room.name,
  getInviteTicket: async () => {
    const r = await session.emitAck('private:invite', { roomId: room.roomId })
    if (!r?.ok) throw new Error('invite failed')
    return r.ticket
  },
  getRoomSecret: () => fromB64u(room.secret),
  requestTimeoutMs: mode === 'ignore' ? 2500 : undefined
})
if (!(await host.start())) { say({ event: 'error', error: host.error.value }); process.exit(2) }
say({ event: 'code', digits: codeToDigits(host.code.value) })
if (mode === 'renew') {
  await new Promise((r) => setTimeout(r, 500))
  await host.renew()
  say({ event: 'code2', digits: codeToDigits(host.code.value) })
}
let handled = false
setInterval(async () => {
  const req = host.pendingRequest.value
  if (!req || handled || mode === 'ignore') return
  handled = true
  const accept = mode !== 'decline'
  await host.decide(accept)
  say({ event: 'decided', accept })
  handled = false
}, 100)
