/**
 * clipshare: Clipboard Share 터미널 클라이언트. 명령 처리.
 * 화면 없는 리눅스에서 웹 그룹 방(초대 링크 → 장기 입장권)에 들어가 보내고 받고, 폴더를 공유한다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import QRCode from 'qrcode'
import { parseArgs, UsageError } from './args.js'
import { makeT, detectLang } from './messages.js'
import { Config, configDirOf, MAX_ROOMS } from './config.js'
import { pickRoom, RoomPickError } from './rooms.js'
import { makeApi, ApiError } from './api.js'
import { Session } from './net.js'
import { DiskFile } from './files.js'
import { roomCrypto, contentHash, plainHash, uploadLockedFile, uploadPublicFile, fileUploadedMessage, sendText, prepareLocked, downloadTo, downloadPublicTo, MAX_FILE_BYTES } from './transfer.js'
import { senderName } from './names.js'
import { Sharer } from './share.js'
import { Receiver } from './receive.js'
import { selectRows, rowPath } from './select.js'
import { resolveServer, DEFAULT_WEB } from './server.js'
import { VERSION } from './ua.js'
import { CliError, formatSize, formatTime, makeProgress, mapLimit, newTextId } from './util.js'
import { buildInviteUrl, sanitizeRoomName } from '../../frontend/src/utils/groupInvite.js'
import { parseInviteLink } from './invite.js'
import { newRoomSecret } from '../../frontend/src/utils/pairCrypto.js'
import { b64u, fromB64u } from '../../frontend/src/utils/lockCrypto.js'
import { resolveFolder } from '../../frontend/src/utils/privateFolder.js'
import { isGroupRoomId } from '../../frontend/src/utils/groupRoom.js'
import { joinWithCode } from './codejoin.js'
import { digitsToCode } from '../../frontend/src/utils/codeCore.js'
import * as svc from './service.js'
import { runMcp } from './mcp.js'

class Ctx {
  constructor(argv, env, io) {
    const { cmd, args, flags } = parseArgs(argv)
    this.cmd = cmd; this.args = args; this.flags = flags; this.env = env
    this.lang = detectLang(env)
    this.t = makeT(this.lang)
    this.out = io.out
    this.err = io.err
    this.json = !!flags.json
    this.server = null
  }
  print(obj) { this.out(JSON.stringify(obj, null, 2)) }
}

function roomLines(ctx, rooms) {
  return rooms.map((r) => ctx.t('roomLine', { id: r.roomId, name: r.name || ctx.t('unnamedRoom') })).join('\n')
}

/** 방 고르기: 규칙 위반은 안내 문구가 붙은 CliError 로 */
function choose(ctx, config) {
  try {
    return pickRoom(config.rooms, ctx.flags.room)
  } catch (e) {
    if (!(e instanceof RoomPickError)) throw e
    const q = ctx.flags.room
    const head = e.code === 'NO_ROOMS' ? ctx.t('noRooms')
      : e.code === 'NEED_ROOM' ? ctx.t('needRoom')
      : e.code === 'AMBIGUOUS' ? ctx.t('roomAmbiguous', { q })
      : ctx.t('roomNotFound', { q })
    throw new CliError(e.candidates.length ? `${head}\n${roomLines(ctx, e.candidates)}` : head, e.code)
  }
}

/** 서버에 붙고 방에 들어간 상태를 만든다 */
async function open(ctx, { room = true, net = false } = {}) {
  const config = new Config(configDirOf(ctx.env))
  const server = resolveServer(ctx.flags, ctx.env)
  let picked = null
  if (room && !net) picked = choose(ctx, config)
  const session = new Session({ server, config, lang: ctx.lang })
  session.onDisconnected = () => ctx.err(ctx.t('reconnecting'))
  session.onReconnected = () => ctx.err(ctx.t('reconnected'))
  try {
    await session.connect(picked ? [picked] : [])
  } catch (e) {
    await session.close()
    throw new CliError(ctx.t('connectFailed', { msg: e?.message || String(e) }), 'CONNECT')
  }
  if (picked && session.badIds.has(picked.roomId)) {
    await session.close()
    throw new CliError(ctx.t('ticketExpired', { name: picked.name || picked.roomId }), 'TICKET')
  }
  const api = makeApi({ server, getSocketId: () => session.socketId })
  const base = { config, server, session, api, room: picked }
  if (net) {
    const roomId = session.ipRoomId
    if (!roomId) { await session.close(); throw new CliError(ctx.t('connectFailed', { msg: 'no network room' }), 'CONNECT') }
    return { ...base, net: true, roomId, target: 'ip', ctx: null }
  }
  if (!picked) return base
  return { ...base, net: false, roomId: picked.roomId, target: picked.roomId, ctx: await roomCrypto(picked) }
}

/**
 * 보내기·목록·받기: --net 이거나, 저장된 방이 없고 방도 지정하지 않았으면 같은 네트워크 방으로 동작한다.
 * 자동으로 그렇게 될 때는 안내 한 줄을 stderr 로 낸다 (--json 출력을 해치지 않는다).
 */
function wantsNet(ctx) {
  if (ctx.flags.net) return true
  if (ctx.flags.room) return false
  if (new Config(configDirOf(ctx.env)).rooms.length > 0) return false
  if (!ctx.quietNet) ctx.err(ctx.t('netAuto'))
  return true
}

const errText = (e) => (e instanceof ApiError ? `${e.message}${e.status ? ` (${e.status})` : ''}` : e?.message || String(e))

// === 방 ===

async function showInvite(ctx, o, room) {
  const res = await o.session.emitAck('private:invite', { roomId: room.roomId })
  if (!res?.ok || typeof res.ticket !== 'string') throw new CliError(ctx.t('inviteFailed'), 'INVITE')
  const origin = (ctx.env.CLIPSHARE_WEB || DEFAULT_WEB).replace(/\/+$/, '')
  const url = buildInviteUrl(origin, { roomId: room.roomId, ticket: res.ticket, secret: fromB64u(room.secret), name: room.name })
  ctx.out(ctx.t('inviteHint'))
  ctx.out(url)
  try { ctx.out(await QRCode.toString(url, { type: 'terminal', small: true, errorCorrectionLevel: 'M' })) } catch { /* QR 실패는 링크만으로 충분 */ }
}

async function cmdJoin(ctx) {
  const link = ctx.args[0]
  if (!link) throw new UsageError('join "<invite link>"')
  const parsed = parseInviteLink(link)
  if (!parsed) throw new CliError(ctx.t('inviteInvalid'), 'INVITE_INVALID')
  const config = new Config(configDirOf(ctx.env))
  if (config.findRoom(parsed.roomId)) { ctx.out(ctx.t('joinAlready', { name: config.findRoom(parsed.roomId).name || parsed.roomId })); return }
  if (config.rooms.length >= MAX_ROOMS) throw new CliError(ctx.t('tooManyRooms'), 'TOO_MANY')
  const o = await open(ctx, { room: false })
  try {
    const res = await o.session.joinTickets([parsed.ticket])
    if (!res.ok) throw new CliError(ctx.t('joinExpired'), 'JOIN')
    if (res.full.includes(parsed.roomId)) throw new CliError(ctx.t('joinFull'), 'FULL')
    const entry = res.rooms.find((r) => r.roomId === parsed.roomId)
    if (!entry) throw new CliError(ctx.t('joinExpired'), 'EXPIRED')
    o.config.upsertRoom({ roomId: parsed.roomId, name: parsed.name, secret: b64u(parsed.secret), ticket: entry.ticket, joinedAt: Date.now() })
    ctx.out(ctx.t('joinOk', { name: parsed.name || ctx.t('unnamedRoom') }))
  } finally { await o.session.close() }
}

async function cmdJoinCode(ctx) {
  const code = digitsToCode(ctx.args.join(' '))
  if (!code) throw new CliError(ctx.t('codeInvalid'), 'CODE_INVALID')
  const config = new Config(configDirOf(ctx.env))
  if (config.rooms.length >= MAX_ROOMS) throw new CliError(ctx.t('tooManyRooms'), 'TOO_MANY')
  const o = await open(ctx, { room: false })
  try {
    const timeoutMs = Number(ctx.env.CLIPSHARE_CODE_TIMEOUT_MS) || undefined
    const res = await joinWithCode({ session: o.session, code, timeoutMs, onWaiting: () => ctx.out(ctx.t('codeWaiting')) })
    if (res.status !== 'joined') {
      const key = { wrong: res.warn ? 'codeWrongWarn' : 'codeWrong', declined: 'codeDeclined', timeout: 'codeTimeout', notFound: res.warn ? 'codeNotFoundWarn' : 'codeNotFound', wait: 'codeWait', busy: 'codeBusy', cancel: 'codeBusy' }[res.status] || 'codeBusy'
      throw new CliError(ctx.t(key, { sec: res.retryAfterSec || 0 }), `CODE_${String(res.status).toUpperCase()}`)
    }
    const { secret, ticket, name } = res.payload
    const roomId = typeof ticket === 'string' ? ticket.split('.')[1] : ''
    let secretBytes = null
    try { secretBytes = fromB64u(secret) } catch { /* 아래에서 실패 처리 */ }
    if (!isGroupRoomId(roomId) || !secretBytes || secretBytes.length !== 32) throw new CliError(ctx.t('codeBad'), 'CODE_BAD')
    const clean = sanitizeRoomName(name)
    const have = o.config.findRoom(roomId)
    if (have) { ctx.out(ctx.t('joinAlready', { name: have.name || roomId })); return }
    const joined = await o.session.joinTickets([ticket])
    if (!joined.ok) throw new CliError(ctx.t('joinExpired'), 'JOIN')
    if (joined.full.includes(roomId)) throw new CliError(ctx.t('joinFull'), 'FULL')
    const entry = joined.rooms.find((r) => r.roomId === roomId)
    if (!entry) throw new CliError(ctx.t('joinExpired'), 'EXPIRED')
    o.config.upsertRoom({ roomId, name: clean, secret: b64u(secretBytes), ticket: entry.ticket, joinedAt: Date.now() })
    ctx.out(ctx.t('joinOk', { name: clean || ctx.t('unnamedRoom') }))
  } finally { await o.session.close() }
}

async function cmdCreate(ctx) {
  const config = new Config(configDirOf(ctx.env))
  if (config.rooms.length >= MAX_ROOMS) throw new CliError(ctx.t('tooManyRooms'), 'TOO_MANY')
  const o = await open(ctx, { room: false })
  try {
    const res = await o.session.emitAck('private:create', {})
    if (!res?.ok || typeof res.roomId !== 'string' || !isGroupRoomId(res.roomId)) throw new CliError(ctx.t('createFailed', { code: res?.error || res?.code || 'FAILED' }), 'CREATE')
    const name = sanitizeRoomName(ctx.args.join(' ')) || sanitizeRoomName(os.hostname()) || 'clipshare'
    const room = { roomId: res.roomId, name, secret: b64u(newRoomSecret()), ticket: res.ticket, joinedAt: Date.now() }
    o.config.upsertRoom(room)
    ctx.out(ctx.t('createOk', { name }))
    ctx.out(`ID: ${room.roomId}`)
    await showInvite(ctx, o, room)
  } finally { await o.session.close() }
}

async function cmdInvite(ctx) {
  const o = await open(ctx)
  try { await showInvite(ctx, o, o.room) } finally { await o.session.close() }
}

async function cmdRooms(ctx) {
  const config = new Config(configDirOf(ctx.env))
  if (ctx.json) { ctx.print(config.rooms.map((r) => ({ roomId: r.roomId, name: r.name || '' }))); return }
  if (config.rooms.length === 0) { ctx.out(ctx.t('roomsEmpty')); return }
  ctx.out(roomLines(ctx, config.rooms))
}

async function cmdLeave(ctx) {
  const config = new Config(configDirOf(ctx.env))
  ctx.flags.room = ctx.args[0] || ctx.flags.room
  const room = choose(ctx, config)
  const server = resolveServer(ctx.flags, ctx.env)
  const session = new Session({ server, config, lang: ctx.lang })
  try {
    await session.connect([room])
    await session.emitAck('private:leave', { roomId: room.roomId })
  } catch { /* 연결이 안 돼도 이 기기의 저장 정보는 지운다 */ } finally { await session.close() }
  config.removeRoom(room.roomId)
  ctx.out(ctx.t('leaveOk', { name: room.name || room.roomId }))
}

// === 보내기 ===

async function readStdin() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  return Buffer.concat(chunks)
}

async function spoolStdin(name) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'clipshare-'))
  const file = path.join(dir, name)
  const fh = await fs.promises.open(file, 'w', 0o600)
  try { for await (const c of process.stdin) await fh.write(c) } finally { await fh.close() }
  return { file, cleanup: () => fs.promises.rm(dir, { recursive: true, force: true }) }
}

async function cmdSend(ctx) {
  const o = await open(ctx, { net: wantsNet(ctx) })
  const progress = makeProgress()
  const results = []
  let failed = false
  try {
    const inputs = ctx.args.length ? ctx.args : []
    if (!inputs.length) throw new CliError(ctx.t('sendNothing'), 'USAGE')
    for (const input of inputs) {
      let cleanup = null
      let abs = input
      let name = path.basename(input)
      try {
        if (input === '-') {
          name = ctx.flags.name || 'stdin'
          const spooled = await spoolStdin(name)
          abs = spooled.file; cleanup = spooled.cleanup
        } else if (ctx.flags.name && inputs.length === 1) name = ctx.flags.name
        const st = await fs.promises.stat(abs).catch(() => null)
        if (!st || !st.isFile()) throw new CliError(ctx.t('sendNotFile', { path: input }), 'NOT_FILE')
        if (st.size === 0) throw new CliError(ctx.t('sendEmpty', { path: input }), 'EMPTY')
        if (st.size > MAX_FILE_BYTES) throw new CliError(ctx.t('sendTooLarge', { path: input }), 'TOO_LARGE')
        const file = await DiskFile.open(abs, name)
        const onProgress = (pct) => progress.set(ctx.t('progress', { name, pct }))
        let msg
        if (o.net) {
          const h = await plainHash(file)
          const up = await uploadPublicFile({ api: o.api, roomId: o.roomId, file, h, onProgress })
          msg = { type: 'file-uploaded', fileName: up.fileName, url: up.url, size: up.size, created: new Date().toISOString(), ...(h ? { h } : {}), roomId: o.roomId }
          results.push({ name, size: up.size, ok: true })
        } else {
          const h = await contentHash(file, o.ctx.hashKey)
          const up = await uploadLockedFile({ api: o.api, ctx: o.ctx, file, h, onProgress })
          msg = fileUploadedMessage(o.roomId, { id: up.id, size: up.size, h })
          results.push({ name, size: up.size, id: up.id, ok: true })
        }
        const ack = await o.session.publish(msg, o.target)
        if (ack?.success === false) throw new CliError(ctx.t('textRate'), ack.code)
        progress.clear()
        if (!ctx.json) ctx.out(ctx.t('sendOk', { name, size: formatSize(file.size) }))
      } catch (e) {
        progress.clear()
        failed = true
        const msg = e?.code === 'FILE_CHANGED' ? ctx.t('fileChanged') : errText(e)
        results.push({ name, ok: false, error: msg })
        if (!ctx.json) ctx.err(ctx.t('sendFailed', { name, msg }))
      } finally { await cleanup?.() }
    }
  } finally { await o.session.close() }
  if (ctx.json) ctx.print(results)
  if (failed) throw new CliError('', 'SEND_FAILED')
}

async function cmdText(ctx) {
  let text = ctx.args.join(' ')
  if (!text && !process.stdin.isTTY) text = (await readStdin()).toString('utf8')
  if (!text.trim()) throw new CliError(ctx.t('textEmpty'), 'EMPTY')
  const o = await open(ctx, { net: wantsNet(ctx) })
  try {
    const res = o.net
      ? await o.session.publish({ type: 'text-shared', textId: newTextId(), timestamp: Date.now(), roomId: o.roomId, content: text.trim() }, 'ip')
      : await sendText({ session: o.session, ctx: o.ctx, text })
    if (res?.success === false) throw new CliError(res.code === 'RATE_LIMITED' ? ctx.t('textRate') : ctx.t('textFailed'), res.code)
    if (ctx.json) ctx.print({ ok: true }); else ctx.out(ctx.t('textOk'))
  } finally { await o.session.close() }
}

// === 목록·받기 ===

/** 방 파일 → 표시용 행 (이름은 잠금을 풀어 알아낸다) */
async function listRows(ctx, o) {
  const files = await o.api.listFiles(o.roomId)
  if (o.net) {
    return files.filter((f) => !f.locked).map((f) => ({ id: f.name, name: f.name, size: f.size, created: f.lastModified, from: senderName(f.uploader, ctx.lang), url: f.url, h: f.h }))
  }
  const locked = files.filter((f) => f.locked)
  const rows = await mapLimit(locked, 6, async (f) => {
    const entry = await prepareLocked({ api: o.api, ctx: o.ctx, id: f.name })
    const folder = f.folder ? await resolveFolder(o.ctx.lock.encKey, f.folder) : undefined
    return { id: f.name, name: entry.name, size: f.size, created: f.lastModified, from: senderName(f.uploader, ctx.lang), folderPath: folder?.path, h: f.h }
  })
  return rows.filter((r) => r.ok).map((r) => r.value)
}

async function cmdLs(ctx) {
  const o = await open(ctx, { net: wantsNet(ctx) })
  try {
    const rows = await listRows(ctx, o)
    if (ctx.json) {
      ctx.print(rows.map((r, i) => ({ n: i + 1, name: r.name, path: rowPath(r), size: r.size, created: r.created, from: r.from, id: r.id, ...(r.h ? { h: r.h } : {}) })))
      return
    }
    if (!rows.length) { ctx.out(ctx.t('lsEmpty')); return }
    const num = String(rows.length).length
    rows.forEach((r, i) => ctx.out(`${String(i + 1).padStart(num)}  ${rowPath(r)}  ${formatSize(r.size)}  ${r.from || '-'}  ${formatTime(r.created)}`))
  } finally { await o.session.close() }
}

async function cmdGet(ctx) {
  if (!ctx.flags.all && !ctx.args.length) throw new CliError(ctx.t('getNothing'), 'USAGE')
  const o = await open(ctx, { net: wantsNet(ctx) })
  const progress = makeProgress()
  const results = []
  let failed = false
  try {
    const rows = await listRows(ctx, o)
    const { picked, missing } = selectRows(rows, ctx.args, !!ctx.flags.all)
    for (const m of missing) { failed = true; ctx.err(ctx.t('getNoMatch', { q: m })) }
    const outDir = path.resolve(ctx.flags.output || '.')
    const taken = new Set()
    for (const r of picked) {
      try {
        const onProgress = (pct) => progress.set(ctx.t('progress', { name: r.name, pct }))
        let saved
        if (o.net) saved = await downloadPublicTo({ url: r.url, dir: outDir, name: r.name, onProgress, taken })
        else {
          const entry = await prepareLocked({ api: o.api, ctx: o.ctx, id: r.id })
          const sub = (r.folderPath || []).map((p) => p.replace(/[/\\\u0000-\u001f\u007f]/g, '_'))
          saved = await downloadTo({ entry, dir: path.join(outDir, ...sub), name: r.name, onProgress, taken })
        }
        progress.clear()
        results.push({ name: r.name, path: saved.path, size: saved.size, ok: true })
        if (!ctx.json) ctx.out(ctx.t('getOk', { path: saved.path }))
      } catch (e) {
        progress.clear()
        failed = true
        results.push({ name: r.name, ok: false, error: errText(e) })
        if (!ctx.json) ctx.err(ctx.t('getFailed', { name: r.name, msg: errText(e) }))
      }
    }
  } finally { await o.session.close() }
  if (ctx.json) ctx.print(results)
  if (failed) throw new CliError('', 'GET_FAILED')
}

// === 폴더 ===

/** 오래 도는 명령(share/receive/sync)의 공통 뼈대. 종료 신호를 받으면 정리하고 끝낸다 */
export async function runLong(ctx, mode, { onSignal } = {}) {
  if (ctx.flags.net) throw new CliError(ctx.t('netUnsupported'), 'USAGE')
  const dir = ctx.args[0]
  if (!dir) throw new UsageError(`${mode} <dir>`)
  const o = await open(ctx)
  const stamp = (line) => ctx.out(`${new Date().toTimeString().slice(0, 8)} ${line}`)
  const features = await o.api.features()
  const roomName = o.room.name || o.room.roomId
  let sharer = null
  let receiver = null
  const stop = async () => {
    ctx.err(ctx.t('shareStop'))
    try { await sharer?.stop() } catch { /* ignore */ }
    receiver?.stop()
    await o.session.close()
  }
  try {
    if (mode === 'share' || mode === 'sync') {
      sharer = new Sharer({ api: o.api, session: o.session, ctx: o.ctx, config: o.config, dir, log: stamp, t: ctx.t, features, roomName })
      await sharer.start()
    }
    if (mode === 'receive' || mode === 'sync') {
      receiver = new Receiver({
        api: o.api, session: o.session, ctx: o.ctx, config: o.config, dir, log: stamp, t: ctx.t, roomName,
        myFolderId: () => sharer?.folderId || '',
        hasLocalHash: (h) => !!sharer?.hasLocalHash(h)
      })
      await receiver.start()
    }
  } catch (e) {
    await stop()
    throw e
  }
  await new Promise((resolve) => {
    const done = () => { resolve() }
    process.once('SIGINT', done)
    process.once('SIGTERM', done)
    onSignal?.(done)
  })
  await stop()
}

// === 서비스 ===

async function cmdService(ctx) {
  const [sub, nameArg] = ctx.args
  const t = ctx.t
  const out = ctx.out
  if (sub === 'install') {
    const modes = ['share', 'receive', 'sync'].filter((m) => ctx.flags[m])
    if (modes.length === 0) throw new CliError(t('serviceNeedMode'), 'USAGE')
    if (modes.length > 1) throw new CliError(t('serviceOneMode'), 'USAGE')
    const mode = modes[0]
    const config = new Config(configDirOf(ctx.env))
    const room = choose(ctx, config)
    const name = ctx.flags.name || svc.defaultServiceName(mode, room)
    if (!svc.NAME_RE.test(name)) throw new CliError(t('serviceBadName'), 'USAGE')
    const dir = path.resolve(ctx.flags[mode])
    const unit = svc.buildUnit({
      name, mode, dir, roomId: room.roomId,
      nodePath: process.execPath, scriptPath: fs.realpathSync(process.argv[1]),
      server: resolveServer(ctx.flags, ctx.env), env: ctx.env
    })
    if (ctx.flags.print) { out(unit); return }
    svc.installService({ unit, name, env: ctx.env, t, out })
    return
  }
  if (sub === 'list') {
    const names = svc.listServices(ctx.env)
    if (!names.length) { out(t('serviceNone')); return }
    if (ctx.json) { ctx.print(names.map((n) => ({ name: n, active: svc.hasSystemctl() ? svc.serviceActive(n) : 'unknown' }))); return }
    for (const n of names) out(`${n}  ${svc.hasSystemctl() ? svc.serviceActive(n) : ''}`.trim())
    return
  }
  if (sub === 'status' || sub === 'logs' || sub === 'uninstall') {
    const name = svc.pickService(svc.listServices(ctx.env), nameArg, t)
    if (sub === 'status') svc.serviceStatus(name, t)
    else if (sub === 'logs') svc.serviceLogs(name, t)
    else svc.uninstallService({ name, env: ctx.env, t, out })
    return
  }
  throw new UsageError('service install|list|status|logs|uninstall')
}

// === 진입 ===

/** 인자 없이 실행했을 때: 방 상태와 다음에 칠 명령 3개 */
function startGuide(ctx) {
  const rooms = new Config(configDirOf(ctx.env)).rooms
  const t = ctx.t
  const lines = [`clipshare ${VERSION}`, '']
  const cmds = [
    `  clipshare send <${t('startFilePlaceholder')}>   ${t('startSend')}`,
    `  clipshare ls   ${t('startLs')}`
  ]
  if (rooms.length === 0) {
    lines.push(t('startNoRoom'), '', t('startNext'), `  clipshare join-code <${t('startCodePlaceholder')}>   ${t('startJoinCode')}`, ...cmds)
  } else {
    lines.push(t('startRooms', { n: rooms.length }), roomLines(ctx, rooms), '', t('startNext'), ...cmds, `  clipshare sync <${t('startDirPlaceholder')}>   ${t('startSync')}`)
  }
  lines.push('', t('startHelp'))
  return lines.join('\n')
}


/** @returns {Promise<number>} 종료 코드 */
export async function main(argv, env = process.env, io = { out: (s) => console.log(s), err: (s) => console.error(s) }) {
  let ctx
  try {
    ctx = new Ctx(argv, env, io)
    if (ctx.flags.version) { ctx.out(`clipshare ${VERSION}`); return 0 }
    if (ctx.flags.help) { ctx.out(ctx.t('usage')); return 0 }
    if (!ctx.cmd) { ctx.out(startGuide(ctx)); return 0 }
    const table = {
      join: cmdJoin, 'join-code': cmdJoinCode, create: cmdCreate, invite: cmdInvite, rooms: cmdRooms, leave: cmdLeave,
      send: cmdSend, text: cmdText, ls: cmdLs, get: cmdGet,
      share: (c) => runLong(c, 'share'), receive: (c) => runLong(c, 'receive'), sync: (c) => runLong(c, 'sync'),
      service: cmdService,
      mcp: (c) => runMcp({ env: c.env, err: c.err, run: (a, io) => main(a, c.env, io) })
    }
    const fn = table[ctx.cmd]
    if (!fn) { io.err(ctx.t('unknownCommand', { cmd: ctx.cmd })); return 1 }
    await fn(ctx)
    return 0
  } catch (e) {
    const t = ctx?.t || makeT(detectLang(env))
    if (e instanceof UsageError) io.err(t('usageError', { msg: e.message }))
    else if (e?.message) io.err(e.message)
    return 1
  }
}

