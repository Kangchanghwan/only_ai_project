#!/usr/bin/env node
/**
 * `clipshare join-code` 통합 시험 (성공·거절·무시(시간 초과)·만료·틀린 코드·잘못된 형식) + install.sh 의 코드 인자.
 * 로컬 백엔드(가짜 R2: backend/src/_devserver.ts, 커밋 금지)와, 웹 초대 화면이 하는 일(createCodeHost)을 하는 호스트 역할 스크립트를 쓴다.
 *   node cli/test/e2e-code.mjs      (E2E_SERVER_CMD / E2E_SERVER_URL 은 e2e.mjs 와 같다)
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clipshare-e2e-code-'))
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }); s.on('error', reject) })
const PORT = Number(process.env.E2E_PORT || (await freePort()))
const FAKE_PORT = Number(process.env.E2E_FAKE_PORT || (await freePort()))
let checks = 0
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log(`  ok  ${msg}`) }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; console.log(`  ok  ${msg}`) }
const step = (s) => console.log(`\n== ${s}`)
const children = new Set()
const killTree = (c) => { try { process.kill(-c.pid, 'SIGKILL') } catch { try { c.kill('SIGKILL') } catch { /* ignore */ } } }
process.on('exit', () => { for (const c of children) killTree(c) })

step('번들 빌드 (CLI + 호스트 역할 스크립트)')
const bin = path.join(tmp, 'bundle', 'clipshare.mjs')
const b = spawnSync(process.execPath, [path.join(root, 'frontend', 'scripts', 'build-cli.mjs'), path.join(tmp, 'bundle')], { encoding: 'utf8' })
assert.equal(b.status, 0, b.stderr)
const { build } = createRequire(path.join(root, 'frontend', 'package.json'))('esbuild')
const hostBin = path.join(tmp, 'host.mjs')
await build({
  entryPoints: [path.join(here, 'code-host.entry.js')], outfile: hostBin, bundle: true, platform: 'node', target: 'node18', format: 'esm', logLevel: 'warning',
  alias: { vue: path.join(root, 'cli', 'src', 'vue-shim.js') }, define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(root, 'frontend', 'node_modules')], external: ['bufferutil', 'utf-8-validate'],
  banner: { js: 'import { createRequire as __r } from "node:module";\nconst require = __r(import.meta.url);' }
})
ok(fs.existsSync(bin) && fs.existsSync(hostBin), '번들 두 개 생성')

let SERVER = process.env.E2E_SERVER_URL || `http://127.0.0.1:${PORT}`
if (!process.env.E2E_SERVER_URL) {
  step('로컬 백엔드(가짜 R2) 시작')
  const cmd = (process.env.E2E_SERVER_CMD || 'npx ts-node src/_devserver.ts').split(' ')
  const server = spawn(cmd[0], cmd.slice(1), { detached: true, cwd: path.join(root, 'backend'), env: { ...process.env, PORT: String(PORT), FAKE_R2_PORT: String(FAKE_PORT) }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(server)
  let slog = ''
  server.stdout.on('data', (d) => { slog += d }); server.stderr.on('data', (d) => { slog += d })
  let up = false
  for (let i = 0; i < 90 && !up; i++) { try { up = (await fetch(`${SERVER}/health`)).ok } catch { await sleep(500) } }
  if (!up) throw new Error(`서버가 뜨지 않았습니다\n${slog.slice(-2000)}`)
  ok(true, `서버 ${SERVER}`)
}

const env = (cfg, lang = 'en_US.UTF-8') => ({ ...process.env, XDG_CONFIG_HOME: cfg, CLIPSHARE_SERVER: SERVER, LANG: lang, LC_ALL: lang })
const run = (cfg, args, o = {}) => { const r = spawnSync(process.execPath, [bin, ...args], { env: { ...env(cfg, o.lang), ...(o.env || {}) }, encoding: 'utf8', input: o.input, timeout: 60000 }); return { code: r.status, out: r.stdout, err: r.stderr } }

/** 호스트 역할 프로세스: 한 줄 JSON 이벤트를 모은다 */
function startHost(cfg, mode) {
  const proc = spawn(process.execPath, [hostBin, mode], { env: env(cfg), stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(proc)
  const events = []
  let buf = ''
  let errs = ''
  proc.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { try { events.push(JSON.parse(buf.slice(0, i))) } catch { /* 무시 */ } buf = buf.slice(i + 1) } })
  proc.stderr.on('data', (d) => { errs += d })
  const waitEvent = async (name, ms = 20000) => { const t0 = Date.now(); for (;;) { const e = events.find((x) => x.event === name); if (e) return e; if (Date.now() - t0 > ms) throw new Error(`호스트 이벤트 대기 초과: ${name} ${errs}`); await sleep(100) } }
  return { events, waitEvent, stop: () => { proc.kill('SIGKILL'); children.delete(proc) } }
}
/** join-code 를 비동기로 돌린다 */
function startJoin(cfg, args, lang) {
  const proc = spawn(process.execPath, [bin, 'join-code', ...args], { env: env(cfg, lang), stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(proc)
  let out = ''; let err = ''
  proc.stdout.on('data', (d) => { out += d }); proc.stderr.on('data', (d) => { err += d })
  const exited = new Promise((r) => proc.once('exit', (code) => r({ code, out, err })))
  return exited
}
const roomsOf = (cfg) => JSON.parse(run(cfg, ['rooms', '--json']).out)
const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex')

try {
  step('준비: A 가 방을 만든다')
  const cfgA = path.join(tmp, 'cfg-a')
  const created = run(cfgA, ['create', 'code room'])
  eq(created.code, 0, `create 성공 ${created.err}`)
  const roomIdA = roomsOf(cfgA)[0].roomId

  step('성공: 웹이 코드를 보여 주고, 승인하면 B 가 방을 저장한다')
  {
    const host = startHost(cfgA, 'approve')
    const { digits } = await host.waitEvent('code')
    ok(/^\d{4}-\d{4}$/.test(digits), `웹이 숫자 코드를 보여 준다 (${digits})`)
    const cfgB = path.join(tmp, 'cfg-b')
    const res = await startJoin(cfgB, [digits])
    eq(res.code, 0, `join-code 성공 ${res.err}`)
    ok(res.out.includes('Press "Let in"'), '웹 승인 대기 문구가 나온다')
    ok(res.out.includes('Joined: code room'), '들어갔다는 문구')
    eq(roomsOf(cfgB).map((r) => r.roomId), [roomIdA], 'B 에 같은 방이 저장됐다')
    ok(!(res.out + res.err).match(/pv1\.|secret|ticket/i), '출력에 비밀·입장권이 없다')
    const ev = await host.waitEvent('decided')
    eq(ev.accept, true, '웹 쪽 승인이 기록됐다')
    // 방 비밀이 PAKE 로 정확히 전달됐는지: B 가 보낸 잠긴 파일을 A 가 받아 해시가 같다
    const f = path.join(tmp, 'hello.bin'); fs.writeFileSync(f, randomBytes(54321))
    eq(run(cfgB, ['send', f]).code, 0, 'B 가 방 비밀로 파일을 보낸다')
    const out = path.join(tmp, 'got'); fs.mkdirSync(out)
    eq(run(cfgA, ['get', 'hello.bin', '-o', out]).code, 0, 'A 가 받는다')
    eq(sha(path.join(out, 'hello.bin')), sha(f), '해시가 같다 (방 비밀 일치)')
    // 같은 코드로 다시 들어가면 이미 들어가 있음
    host.stop()
  }

  step('거절: 웹이 거절하면 방이 저장되지 않는다')
  {
    const host = startHost(cfgA, 'decline')
    const { digits } = await host.waitEvent('code')
    const cfgC = path.join(tmp, 'cfg-c')
    const res = await startJoin(cfgC, [digits.replace('-', '')])
    eq(res.code, 1, '종료 코드 1')
    ok(res.err.includes('declined on the web'), `거절 문구 (${res.err.trim()})`)
    eq(roomsOf(cfgC), [], '방이 저장되지 않았다')
    host.stop()
  }

  step('한국어 문구')
  {
    const host = startHost(cfgA, 'decline')
    const { digits } = await host.waitEvent('code')
    const res = await startJoin(path.join(tmp, 'cfg-ko'), [digits], 'ko_KR.UTF-8')
    ok(res.err.includes('웹에서 거절했습니다'), `거절(ko): ${res.err.trim()}`)
    host.stop()
  }

  step('무시: 웹이 응답하지 않으면 시간 초과')
  {
    const host = startHost(cfgA, 'ignore')
    const { digits } = await host.waitEvent('code')
    const cfgD = path.join(tmp, 'cfg-d')
    const res = await startJoin(cfgD, [digits])
    eq(res.code, 1, '종료 코드 1')
    ok(res.err.includes('Time ran out'), `시간 초과 문구 (${res.err.trim()})`)
    eq(roomsOf(cfgD), [], '방이 저장되지 않았다')
    host.stop()
  }

  step('만료: 코드가 새 코드로 바뀐 뒤 옛 코드')
  {
    const host = startHost(cfgA, 'renew')
    const { digits } = await host.waitEvent('code')
    await host.waitEvent('code2')
    const cfgE = path.join(tmp, 'cfg-e')
    const res = await startJoin(cfgE, [digits])
    eq(res.code, 1, '종료 코드 1')
    ok(res.err.includes('No room has that code') || res.err.includes('not right'), `만료 문구 (${res.err.trim()})`)
    eq(roomsOf(cfgE), [], '방이 저장되지 않았다')
    host.stop()
  }

  step('틀린 코드: 경로는 맞고 뒤 두 자리가 틀리면 거부')
  {
    const host = startHost(cfgA, 'approve')
    const { digits } = await host.waitEvent('code')
    const [a, b2] = digits.split('-')
    const wrongTail = `${a}-${b2.slice(0, 2)}${b2.slice(2) === '00' ? '01' : '00'}`
    const cfgF = path.join(tmp, 'cfg-f')
    const res = await startJoin(cfgF, [wrongTail])
    eq(res.code, 1, '종료 코드 1')
    ok(res.err.includes('not right'), `틀림 문구 (${res.err.trim()})`)
    eq(roomsOf(cfgF), [], '방이 저장되지 않았다')
    host.stop()
  }

  step('형식 오류: 코드 없음·자리 부족·23 초과')
  for (const bad of [[], ['1234'], ['4829-1376']]) {
    const r = run(path.join(tmp, 'cfg-g'), ['join-code', ...bad])
    eq(r.code, 1, `join-code ${bad.join(' ') || '(없음)'} → 종료 코드 1`)
  }
  ok(run(path.join(tmp, 'cfg-g'), ['join-code', '4829-1376']).err.includes('00 to 23'), '형식 안내 문구')

  step('install.sh: 코드 인자 → 설치 뒤 join-code (curl | sh -s 코드 와 같은 경로)')
  {
    // 번들과 install.sh 를 로컬 HTTP 로 내려 준다
    const files = { '/cli/clipshare.mjs': bin, '/cli/install.sh': path.join(root, 'cli', 'install.sh') }
    const web = http.createServer((req, res) => { const f = files[req.url]; if (!f) { res.writeHead(404).end(); return } res.writeHead(200).end(fs.readFileSync(f)) })
    await new Promise((r) => web.listen(0, '127.0.0.1', r))
    const base = `http://127.0.0.1:${web.address().port}/cli`
    const host = startHost(cfgA, 'approve')
    const { digits } = await host.waitEvent('code')
    const binDir = path.join(tmp, 'bin'); const cfgH = path.join(tmp, 'cfg-h')
    const sh = (code) => new Promise((resolve) => {
      const p = spawn('sh', ['-s', ...(code ? [code] : [])], { env: { ...env(cfgH), CLIPSHARE_BASE: base, CLIPSHARE_BIN_DIR: binDir, HOME: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
      let out = ''; let err = ''
      p.stdout.on('data', (d) => { out += d }); p.stderr.on('data', (d) => { err += d })
      p.on('exit', (c) => resolve({ code: c, out, err }))
      p.stdin.end(fs.readFileSync(path.join(root, 'cli', 'install.sh'))) // 스크립트가 표준입력(파이프)으로 들어온다
    })
    const bad = await sh('12-34')
    eq(bad.code, 2, '잘못된 코드는 설치 전에 거절 (종료 코드 2)')
    ok(!fs.existsSync(path.join(binDir, 'clipshare')), '잘못된 코드면 설치하지 않는다')
    const r = await sh(digits)
    eq(r.code, 0, `설치+입장 성공 ${r.err}`)
    ok(fs.existsSync(path.join(binDir, 'clipshare')), '설치됨')
    ok(r.out.includes('Joined: code room'), `입장 문구 (${r.out.trim().split('\n').slice(-2).join(' / ')})`)
    eq(roomsOf(cfgH).map((x) => x.roomId), [roomIdA], '저장된 방')
    const plain = await sh('')
    eq(plain.code, 0, '코드 없이는 설치만 한다')
    ok(!plain.out.includes('Joined'), '코드 없으면 입장하지 않는다')
    host.stop(); web.close()
  }

  step('저장된 방이 없으면 같은 네트워크 방으로 자동 동작 + 안내 한 줄')
  {
    const cfgN = path.join(tmp, 'cfg-net')
    const f = path.join(tmp, 'net.bin'); fs.writeFileSync(f, randomBytes(2048))
    const s = run(cfgN, ['send', f])
    eq(s.code, 0, `send 성공 ${s.err}`)
    ok(s.err.includes('same-network room'), '안내 한 줄(stderr)')
    const l = run(cfgN, ['ls', '--json'])
    eq(l.code, 0, 'ls 성공')
    ok(JSON.parse(l.out).some((x) => x.name === 'net.bin'), '같은 네트워크 방 목록에 보인다 (stdout 은 JSON 그대로)')
    const g = run(cfgN, ['get', 'net.bin', '-o', path.join(tmp, 'netout')])
    eq(g.code, 0, 'get 성공')
    eq(sha(path.join(tmp, 'netout', 'net.bin')), sha(f), '해시 일치')
    const sync = run(cfgN, ['sync', path.join(tmp, 'netout')])
    eq(sync.code, 1, '폴더 명령은 방이 필요하다고 안내한다')
    ok(sync.err.includes('join-code'), 'join-code 를 안내한다')
  }

  step('인자 없이 실행: 시작 안내')
  {
    const none = run(path.join(tmp, 'cfg-none'), [])
    eq(none.code, 0, '종료 코드 0')
    ok(none.out.includes('join-code') && none.out.includes('clipshare ls'), '다음에 칠 명령이 나온다')
    const withRoom = run(cfgA, [])
    ok(withRoom.out.includes('Rooms: 1 saved') && withRoom.out.includes('code room'), '저장된 방이 있으면 방 상태가 나온다')
  }
  console.log(`\n통과: ${checks}개 확인`)
  process.exitCode = 0
} catch (e) {
  console.error('\n실패:', e?.stack || e)
  process.exitCode = 1
} finally {
  if (process.exitCode === 0 || process.env.E2E_KEEP !== '1') fs.rmSync(tmp, { recursive: true, force: true })
  setTimeout(() => process.exit(process.exitCode ?? 0), 100)
}
