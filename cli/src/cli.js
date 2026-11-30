// 번들 진입점: Node 18 은 globalThis.crypto 가 없어서 먼저 채운다.
import { webcrypto } from 'node:crypto'
if (!globalThis.crypto || !globalThis.crypto.subtle) globalThis.crypto = webcrypto
// 오래 도는 명령(share/receive/sync)이 예상 못 한 오류 하나로 멈추지 않게 기록만 하고 이어 간다. 잡히지 않은 예외는 종료해 서비스가 다시 띄우게 한다
process.on('unhandledRejection', (e) => console.error(`unhandled: ${e?.message || e}`))
process.on('uncaughtException', (e) => { console.error(`fatal: ${e?.message || e}`); process.exit(1) })
const { main } = await import('./main.js')
process.exitCode = await main(process.argv.slice(2))
// 열려 있는 소켓·타이머가 남아도 명령이 끝나면 곧 끝낸다 (share/receive/sync 는 신호를 받을 때까지 main 이 끝나지 않는다)
setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref?.()
