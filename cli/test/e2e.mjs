#!/usr/bin/env node
/**
 * clipshare 통합 시험. 로컬 백엔드(가짜 R2)에 대해 실제 번들(clipshare.mjs)을 돌려 본다.
 *
 *   node cli/test/e2e.mjs
 *
 * 환경변수
 *   E2E_SERVER_CMD   가짜 R2 로 백엔드를 띄우는 명령 (backend 폴더에서 실행, PORT·FAKE_R2_PORT 를 환경으로 받는다).
 *                    기본 "npx ts-node src/_devserver.ts". 이 시험용 서버 파일(backend/src/_devserver.ts)은 커밋하지 않는다:
 *                    R2Service.prototype 을 메모리 구현으로 바꾼 뒤 ./server 를 require 하는 몇십 줄짜리 파일이다.
 *   E2E_SERVER_URL   이미 떠 있는 서버를 쓰려면 (재접속 시험은 건너뛴다)
 *   E2E_PORT / E2E_FAKE_PORT  서버·가짜 R2 포트 (기본: 비어 있는 포트)
 *   E2E_SYNC_SECONDS sync 반복 0 확인 시간 (기본 30)
 *   E2E_BIG=0        64MiB 넘는 파일(두 조각) 시험을 건너뛴다
 *
 * 확인하는 것: create → join(두 번째 설정 폴더) → send/ls/get 해시 일치(작은 파일, 20MB, 70MB, 텍스트, 표준입력)
 *  → share/receive 로 다른 프로세스에 폴더 전달(수정·추가·삭제 반영, 원본 삭제해도 내 파일 유지)
 *  → 서버가 폴더를 "실시간" 으로 보여 주는지 → sync 두 개가 서로 받고 N초 동안 반복 복사 0
 *  → 서버 재시작 뒤 자동 재연결·재등록 → 서비스 유닛 출력
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import net from 'node:net'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clipshare-e2e-'))
/** 비어 있는 포트 두 개(백엔드, 가짜 R2). E2E_PORT 로 고정할 수 있다 */
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }); s.on('error', reject) })
const PORT = Number(process.env.E2E_PORT || (await freePort()))
const FAKE_PORT = Number(process.env.E2E_FAKE_PORT || (await freePort()))
const SYNC_SECONDS = Number(process.env.E2E_SYNC_SECONDS || 30)
let checks = 0
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log(`  ok  ${msg}`) }
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; console.log(`  ok  ${msg}`) }
const step = (s) => console.log(`\n== ${s}`)

const children = new Set()
const killTree = (c) => { try { process.kill(-c.pid, 'SIGKILL') } catch { try { c.kill('SIGKILL') } catch { /* ignore */ } } }
const cleanup = () => { for (const c of children) killTree(c) }
process.on('exit', cleanup)

// === 번들 만들기 ===
step('번들 빌드')
const bin = path.join(tmp, 'bundle', 'clipshare.mjs')
const b = spawnSync(process.execPath, [path.join(root, 'frontend', 'scripts', 'build-cli.mjs'), path.join(tmp, 'bundle')], { encoding: 'utf8' })
assert.equal(b.status, 0, b.stderr)
ok(fs.existsSync(bin), '번들 clipshare.mjs 생성')

// === 서버 ===
let server = null
let SERVER = process.env.E2E_SERVER_URL || `http://127.0.0.1:${PORT}`
const canRestart = !process.env.E2E_SERVER_URL
async function startServer() {
  const cmd = (process.env.E2E_SERVER_CMD || 'npx ts-node src/_devserver.ts').split(' ')
  // npx 가 자식 프로세스를 따로 띄우므로 프로세스 그룹째로 끝낸다(detached)
  server = spawn(cmd[0], cmd.slice(1), { detached: true, cwd: path.join(root, 'backend'), env: { ...process.env, PORT: String(PORT), FAKE_R2_PORT: String(FAKE_PORT), AWAY_GRACE_SEC: '2' }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(server)
  let log = ''
  server.stdout.on('data', (d) => { log += d })
  server.stderr.on('data', (d) => { log += d })
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(`${SERVER}/health`); if (r.ok) return } catch { /* 아직 */ }
    await sleep(500)
  }
  throw new Error(`서버가 뜨지 않았습니다\n${log.slice(-2000)}`)
}
async function stopServer() {
  const s = server
  server = null
  const exited = new Promise((r) => s.once('exit', r))
  killTree(s)
  await exited
  children.delete(s)
  await sleep(1500)
}
if (canRestart) { step('로컬 백엔드(가짜 R2) 시작'); await startServer(); ok(true, `서버 ${SERVER}`) }

// === 도우미 ===
const cfgA = path.join(tmp, 'cfg-a')
const cfgB = path.join(tmp, 'cfg-b')
const env = (cfg) => ({ ...process.env, XDG_CONFIG_HOME: cfg, CLIPSHARE_SERVER: SERVER, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' })
function run(cfg, args, { input } = {}) {
  const r = spawnSync(process.execPath, [bin, ...args], { env: env(cfg), encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 })
  return { code: r.status, out: r.stdout, err: r.stderr }
}
function long(cfg, args, name) {
  const logFile = path.join(tmp, `${name}.log`)
  const fd = fs.openSync(logFile, 'w')
  const proc = spawn(process.execPath, [bin, ...args], { env: env(cfg), stdio: ['ignore', fd, fd] })
  children.add(proc)
  const exited = new Promise((r) => proc.once('exit', (code, sig) => r({ code, sig })))
  return { proc, exited, log: () => fs.readFileSync(logFile, 'utf8'), stop: async () => { proc.kill('SIGINT'); return Promise.race([exited, sleep(8000).then(() => 'timeout')]) } }
}
async function waitFor(fn, what, ms = 40000) {
  const t0 = Date.now()
  for (;;) {
    try { const v = await fn(); if (v) return v } catch { /* 다시 */ }
    if (Date.now() - t0 > ms) throw new Error(`시간 초과: ${what}`)
    await sleep(500)
  }
}
const listDir = (d) => {
  const out = []
  const walk = (cur) => { for (const e of fs.readdirSync(cur, { withFileTypes: true })) { const p = path.join(cur, e.name); if (e.isDirectory()) walk(p); else out.push(path.relative(d, p).split(path.sep).join('/')) } }
  if (fs.existsSync(d)) walk(d)
  return out.sort()
}
const hasPart = (d) => listDir(d).some((n) => n.endsWith('.clipshare.part'))

try {
  // === 1단계: 방·보내기·받기 ===
  step('create → join')
  const created = run(cfgA, ['create', 'e2e room'])
  eq(created.code, 0, `create 성공 ${created.err}`)
  const link = (created.out.match(/https?:\/\/\S+#\/pv\?\S+/) || [])[0]
  ok(!!link, '초대 링크가 나온다')
  ok(/█|▄|▀/.test(created.out), '터미널 QR 이 나온다')
  const roomIdA = JSON.parse(run(cfgA, ['rooms', '--json']).out)[0].roomId
  const joined = run(cfgB, ['join', link])
  eq(joined.code, 0, `join 성공 ${joined.err}`)
  eq(JSON.parse(run(cfgB, ['rooms', '--json']).out)[0].roomId, roomIdA, '두 번째 설정 폴더에 같은 방이 저장됐다')
  ok(!JSON.stringify(run(cfgB, ['rooms', '--json']).out).match(/pv1\.|secret|ticket/i), 'rooms --json 에 비밀·입장권이 없다')
  const modeOf = (p) => (fs.statSync(p).mode & 0o777).toString(8)
  eq([modeOf(path.join(cfgB, 'clipshare')), modeOf(path.join(cfgB, 'clipshare', 'rooms.json'))], ['700', '600'], '설정 디렉터리 700, 파일 600')

  step('send / ls / get (해시 일치)')
  const src = path.join(tmp, 'src'); fs.mkdirSync(src)
  const small = path.join(src, '작은 파일.bin'); fs.writeFileSync(small, randomBytes(123457))
  const mid = path.join(src, 'twenty.bin'); fs.writeFileSync(mid, randomBytes(20 * 1024 * 1024))
  const files = [small, mid]
  if (process.env.E2E_BIG !== '0') { const big = path.join(src, 'seventy.bin'); fs.writeFileSync(big, randomBytes(70 * 1024 * 1024)); files.push(big) }
  const sent = run(cfgA, ['send', ...files, '--json'])
  eq(sent.code, 0, `send 성공 ${sent.err}`)
  const sentJson = JSON.parse(sent.out)
  ok(sentJson.every((r) => r.ok) && sentJson.length === files.length, `파일 ${files.length}개를 보냈다`)
  ok(!sent.out.match(/deleteKey|secret|ticket|pv1\./i), 'send --json 에 비밀이 없다')
  const piped = run(cfgA, ['send', '-', '--name', 'piped.txt'], { input: 'from stdin\n' })
  eq(piped.code, 0, '표준입력 보내기')
  const txt = run(cfgA, ['text', '터미널에서 보낸 글'])
  eq(txt.code, 0, `text 성공 ${txt.err}`)

  const ls = JSON.parse(run(cfgB, ['ls', '--json']).out)
  eq(ls.map((r) => r.name).sort(), [...files.map((f) => path.basename(f)), 'piped.txt'].sort(), 'ls 에 이름이 풀려 보인다')
  ok(ls.every((r) => /Linux|Mac|Windows|·/.test(r.from)), `보낸 기기 표시: ${ls[0].from}`)
  const outDir = path.join(tmp, 'got'); fs.mkdirSync(outDir)
  const got = run(cfgB, ['get', '--all', '-o', outDir])
  eq(got.code, 0, `get --all 성공 ${got.err}`)
  for (const f of files) eq(sha(path.join(outDir, path.basename(f))), sha(f), `해시 일치: ${path.basename(f)}`)
  eq(fs.readFileSync(path.join(outDir, 'piped.txt'), 'utf8'), 'from stdin\n', '표준입력으로 보낸 파일 내용')
  ok(!hasPart(outDir), '임시 파일이 남지 않았다')
  const again = run(cfgB, ['get', '1', '2', '-o', outDir])
  eq(again.code, 0, '번호로 받기')
  ok(listDir(outDir).some((n) => /\(1\)/.test(n)), '이름이 겹치면 "이름 (1)" 로 저장')
  eq(run(cfgB, ['get', '없는파일', '-o', outDir]).code, 1, '없는 파일은 오류 종료')

  step('방 선택 규칙')
  const cfgC = path.join(tmp, 'cfg-c')
  const noRoomLs = run(cfgC, ['ls'])
  eq(noRoomLs.code, 0, '저장된 방이 없으면 같은 네트워크 방으로 동작')
  ok(noRoomLs.err.includes('same-network room'), '그때 안내 한 줄이 나온다')
  eq(run(cfgC, ['ls', '--room', 'nope']).code, 1, '방을 지정했는데 저장된 방이 없으면 오류')
  const second = run(cfgB, ['create', 'second'])
  eq(second.code, 0, '두 번째 방 만들기')
  const amb = run(cfgB, ['ls'])
  eq(amb.code, 1, '방이 둘이면 --room 없이 오류')
  ok(amb.err.includes(roomIdA), '오류에 방 목록을 안내')
  eq(run(cfgB, ['ls', '--room', 'e2e room', '--json']).code, 0, '--room 이름으로 선택')
  eq(run(cfgB, ['leave', 'second']).code, 0, 'leave')
  eq(JSON.parse(run(cfgB, ['rooms', '--json']).out).length, 1, '나간 방은 목록에서 사라진다')

  step('같은 네트워크(--net) 방')
  const netFile = path.join(src, 'net.txt'); fs.writeFileSync(netFile, 'net room file')
  eq(run(cfgA, ['send', netFile, '--net']).code, 0, '--net 보내기')
  eq(run(cfgA, ['text', 'net text', '--net']).code, 0, '--net 텍스트')
  const nls = JSON.parse(run(cfgB, ['ls', '--net', '--json']).out)
  ok(nls.some((r) => r.name === 'net.txt'), '--net ls')
  const nout = path.join(tmp, 'netout'); fs.mkdirSync(nout)
  eq(run(cfgB, ['get', 'net.txt', '--net', '-o', nout]).code, 0, '--net get')
  eq(fs.readFileSync(path.join(nout, 'net.txt'), 'utf8'), 'net room file', '--net 내용 일치')

  // === 2단계: 폴더 ===
  step('share → receive')
  const shareDir = path.join(tmp, 'A', 'docs'); fs.mkdirSync(path.join(shareDir, 'sub', 'deep'), { recursive: true })
  fs.writeFileSync(path.join(shareDir, 'a.txt'), 'alpha\n')
  fs.writeFileSync(path.join(shareDir, 'sub', 'b.bin'), randomBytes(50000))
  fs.writeFileSync(path.join(shareDir, 'sub', 'deep', 'c.txt'), 'deep\n')
  fs.writeFileSync(path.join(shareDir, '.secret'), 'hidden')
  const recvDir = path.join(tmp, 'B', 'inbox')
  const sh = long(cfgA, ['share', shareDir], 'share-a')
  await waitFor(() => /Uploaded: sub\/deep\/c\.txt/.test(sh.log()), 'share 첫 업로드')
  const rc = long(cfgB, ['receive', recvDir], 'recv-b')
  // 앞 단계에서 보낸 낱개 파일도 방에 있으므로, 폴더 파일만 본다
  await waitFor(() => listDir(path.join(recvDir, 'docs')).length >= 3, 'receive 첫 저장')
  eq(listDir(path.join(recvDir, 'docs')), ['a.txt', 'sub/b.bin', 'sub/deep/c.txt'], '폴더 구조대로 저장 (숨김 파일 제외)')
  eq(sha(path.join(recvDir, 'docs', 'sub', 'b.bin')), sha(path.join(shareDir, 'sub', 'b.bin')), '폴더 파일 해시 일치')
  ok(!hasPart(recvDir), '받기 임시 파일이 남지 않았다')

  step('서버가 폴더를 실시간 묶음으로 보여 주는지')
  const raw = await rawRoomView(cfgA, 'e2e room')
  ok(raw.folders.length === 3 && raw.folders.every((f) => f.status === 'live' && typeof f.ep === 'string' && f.ep.length >= 20 && !f.path), '서버 목록의 폴더 파일 3개: 암호화 경로(ep)·live')
  ok(new Set(raw.folders.map((f) => f.id)).size === 1, '한 폴더 ID 로 묶인다')
  ok(raw.paths.every((p) => p === 'docs' || p.startsWith('docs/')), `웹이 푸는 경로: ${raw.paths.join(', ')}`)

  step('수정·추가 반영, 원본 삭제해도 내 파일 유지')
  fs.writeFileSync(path.join(shareDir, 'a.txt'), 'alpha changed\n')
  fs.writeFileSync(path.join(shareDir, 'new.txt'), 'new file\n')
  await waitFor(() => fs.existsSync(path.join(recvDir, 'docs', 'new.txt')) && fs.readFileSync(path.join(recvDir, 'docs', 'a.txt'), 'utf8') === 'alpha changed\n', '수정·추가 반영', 30000)
  eq(listDir(path.join(recvDir, 'docs')), ['a.txt', 'new.txt', 'sub/b.bin', 'sub/deep/c.txt'], '수정은 덮어쓰고 복사본을 만들지 않는다')
  fs.rmSync(path.join(shareDir, 'new.txt'))
  await waitFor(() => /Deleted: new\.txt/.test(sh.log()), '원본 삭제가 서버에 반영', 20000)
  await sleep(4000)
  ok(fs.existsSync(path.join(recvDir, 'docs', 'new.txt')), '원본에서 지워도 받은 파일은 남는다')
  ok((await sh.stop()).code === 0, 'share 가 SIGINT 로 정상 종료')
  const afterStop = await rawRoomView(cfgA, 'e2e room')
  ok(afterStop.folders.every((f) => f.status === 'offline'), '공유를 끝내면 서버에 offline 으로 알린다')

  step('1000개 초과·빈 폴더 오류')
  const emptyDir = path.join(tmp, 'empty'); fs.mkdirSync(emptyDir)
  eq(run(cfgA, ['share', emptyDir]).code, 1, '빈 폴더는 오류')
  const manyDir = path.join(tmp, 'many'); fs.mkdirSync(manyDir)
  for (let i = 0; i < 1001; i++) fs.writeFileSync(path.join(manyDir, `f${i}.txt`), String(i))
  const many = run(cfgA, ['share', manyDir])
  eq(many.code, 1, '1000개 초과는 오류')
  ok(/1000/.test(many.err), '오류 문구에 한도가 있다')

  step('sync 두 개: 서로 받고 반복 복사 0')
  await rc.stop()
  // 앞 단계 파일이 많은 방과 섞이지 않게 새 방을 쓴다
  const syncRoom = run(cfgA, ['create', 'sync room'])
  eq(syncRoom.code, 0, '동기화용 방 만들기')
  eq(run(cfgB, ['join', (syncRoom.out.match(/https?:\/\/\S+#\/pv\?\S+/) || [])[0]]).code, 0, '동기화용 방 join')
  const syA = path.join(tmp, 'SA', 'proj'); const syB = path.join(tmp, 'SB', 'proj')
  fs.mkdirSync(path.join(syA, 'x'), { recursive: true }); fs.mkdirSync(syB, { recursive: true })
  fs.writeFileSync(path.join(syA, 'x', 'alpha.txt'), 'alpha from A\n')
  fs.writeFileSync(path.join(syB, 'beta.txt'), 'beta from B\n')
  const sa = long(cfgA, ['sync', syA, '--room', 'sync room'], 'sync-a')
  const sb = long(cfgB, ['sync', syB, '--room', 'sync room'], 'sync-b')
  // 같은 방에는 앞 단계의 파일(docs, 낱개 파일)도 있다. 이 시험은 proj 폴더의 교환을 본다
  await waitFor(() => fs.existsSync(path.join(syB, 'proj', 'x', 'alpha.txt')), 'A → B', 60000)
  await waitFor(() => fs.existsSync(path.join(syA, 'proj', 'beta.txt')), 'B → A', 60000)
  ok(true, '두 쪽이 서로의 파일을 받았다')
  await sleep(12000) // 받은 파일이 스캔에 잡혀 건너뛰기 처리될 시간
  const snapA = listDir(path.dirname(syA)).join('|'); const snapB = listDir(path.dirname(syB)).join('|')
  const countLogs = (s) => ({ up: (s.log().match(/Uploaded:/g) || []).length, saved: (s.log().match(/Saved:/g) || []).length })
  const baseA = countLogs(sa); const baseB = countLogs(sb)
  console.log(`  .. 안정 상태: A ${JSON.stringify(baseA)} B ${JSON.stringify(baseB)}, ${SYNC_SECONDS}초 지켜본다`)
  await sleep(SYNC_SECONDS * 1000)
  eq([countLogs(sa), countLogs(sb)], [baseA, baseB], `${SYNC_SECONDS}초 동안 새로 올리거나 저장한 것이 0`)
  eq([listDir(path.dirname(syA)).join('|'), listDir(path.dirname(syB)).join('|')], [snapA, snapB], '폴더 내용도 그대로(반복 복사 0)')
  ok(!listDir(path.dirname(syA)).some((n) => /\(\d+\)/.test(n)) && !listDir(path.dirname(syB)).some((n) => /\(\d+\)/.test(n)), '"(1)" 복사본이 없다')
  ok(/Skipped/.test(sa.log()) || /Skipped/.test(sb.log()), '받은 사본은 올리지 않고 건너뛰었다')

  // === 재연결 ===
  if (canRestart) {
    step('서버 재시작 → 자동 재연결')
    await stopServer()
    await startServer()
    await sleep(8000)
    fs.writeFileSync(path.join(syA, 'after-restart.txt'), 'written after restart\n')
    await waitFor(() => fs.existsSync(path.join(syB, 'proj', 'after-restart.txt')), '재연결 뒤 전달', 60000)
    ok(true, '서버를 다시 띄운 뒤에도 sync 가 이어진다')
    const live = await rawRoomView(cfgA, 'sync room')
    ok(live.folders.some((f) => f.status === 'live'), '재연결 뒤 공유자를 다시 등록했다(live)')
  }
  await sa.stop(); await sb.stop()

  // === 3단계: 서비스 유닛 ===
  step('service install --print')
  const unit = run(cfgA, ['service', 'install', '--room', 'e2e room', '--sync', syA, '--name', 'e2e', '--print'])
  eq(unit.code, 0, `유닛 출력 ${unit.err}`)
  ok(unit.out.includes('Restart=always') && unit.out.includes('RestartSec=5') && unit.out.includes(`Environment=CLIPSHARE_SERVER=${SERVER}`) && new RegExp(`ExecStart=${process.execPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\S*clipshare\\.mjs sync `).test(unit.out), '유닛에 ExecStart(절대 경로)·Restart·서버 환경변수')
  ok(!unit.out.match(/pv1\.|secret|ticket/i), '유닛에 비밀이 없다')
  eq(run(cfgA, ['service', 'install', '--room', 'e2e room', '--print']).code, 1, '폴더 지정이 없으면 오류')

  console.log(`\nE2E 통과: 확인 ${checks}개`)
  process.exitCode = 0
} catch (e) {
  console.error(`\nE2E 실패: ${e?.message || e}`)
  for (const f of fs.readdirSync(tmp).filter((n) => n.endsWith('.log'))) console.error(`--- ${f}\n${fs.readFileSync(path.join(tmp, f), 'utf8').slice(-1500)}`)
  process.exitCode = 1
} finally {
  cleanup()
  if (process.exitCode === 0 || process.env.E2E_KEEP !== '1') fs.rmSync(tmp, { recursive: true, force: true })
  setTimeout(() => process.exit(process.exitCode ?? 0), 100)
}

/** 서버가 방 목록에 어떻게 내려 주는지 직접 본다 (웹과 같은 입장·토큰·목록 호출) */
async function rawRoomView(cfg, roomName) {
  const frontendRequire = createRequire(path.join(root, 'frontend', 'package.json'))
  const { io } = frontendRequire('socket.io-client')
  const rooms = JSON.parse(fs.readFileSync(path.join(cfg, 'clipshare', 'rooms.json'), 'utf8')).rooms
  const room = rooms.find((r) => r.name === roomName)
  const socket = io(SERVER, { transports: ['websocket'], auth: { deviceId: randomBytes(12).toString('hex'), clientId: randomBytes(12).toString('hex'), roster: 2 } })
  try {
    await new Promise((res, rej) => { socket.once('registered', res); socket.once('connect_error', rej) })
    const join = await new Promise((res) => socket.emit('private:join', { tickets: [room.ticket] }, res))
    const entry = join.rooms.find((r) => r.roomId === room.roomId)
    const resp = await fetch(`${SERVER}/api/r2/files/${room.roomId}?limit=1000`, { headers: { 'x-room-token': entry.roomToken } })
    const { files } = await resp.json()
    const folders = files.filter((f) => f.folder).map((f) => ({ ...f.folder }))
    // 웹처럼 방 열쇠로 경로를 푼다 (번들 안의 같은 모듈)
    const { deriveRoomLock } = await import(path.join(root, 'frontend', 'src', 'utils', 'pairCrypto.js'))
    const { resolveFolder } = await import(path.join(root, 'frontend', 'src', 'utils', 'privateFolder.js'))
    const { fromB64u } = await import(path.join(root, 'frontend', 'src', 'utils', 'lockCrypto.js'))
    const lock = await deriveRoomLock(fromB64u(room.secret), room.roomId)
    const paths = []
    for (const f of files.filter((x) => x.folder)) { const r = await resolveFolder(lock.encKey, f.folder); if (r) paths.push(r.path.join('/')) }
    return { folders, paths }
  } finally { socket.close() }
}
