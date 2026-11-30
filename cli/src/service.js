/**
 * systemd 사용자 서비스: 유닛 파일 만들기와 systemctl/journalctl 호출.
 * 유닛은 ~/.config/systemd/user/clipshare-<이름>.service. ExecStart 는 절대 경로 node + 이 스크립트.
 * 로그아웃 뒤에도 돌리려면 사용자가 loginctl enable-linger 를 직접 실행한다 (자동으로 하지 않는다).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { CliError } from './util.js'

export const NAME_RE = /^[A-Za-z0-9_.-]{1,40}$/
export const UNIT_PREFIX = 'clipshare-'

/** systemd 설정값 따옴표: 공백·특수문자가 있으면 "..." 로 감싸고 \ " % $ 를 이스케이프한다 */
export function quoteArg(s) {
  const v = String(s)
  if (/^[A-Za-z0-9_@+=:,./-]+$/.test(v)) return v
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`
}

export function unitDir(env = process.env, home = os.homedir()) {
  // systemd 사용자 관리자는 로그인 환경의 설정 폴더를 읽는다. 셸에서만 XDG_CONFIG_HOME 을 바꾼 경우 그 아래에 쓰면 systemctl 이 찾지 못하므로 ~/.config 로 고정한다
  return path.join(home, '.config', 'systemd', 'user')
}
export const unitName = (name) => `${UNIT_PREFIX}${name}.service`

/** 방 이름·모드로 기본 서비스 이름을 만든다 */
export function defaultServiceName(mode, room) {
  const slug = String(room?.name || '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 20)
  const tail = String(room?.roomId || '').replace(/^prv-g-/, '').slice(0, 6)
  return `${mode}-${slug || 'room'}-${tail}`.slice(0, 40)
}

/**
 * 유닛 파일 내용.
 * @param {{name:string, mode:'share'|'receive'|'sync', dir:string, roomId:string, nodePath:string, scriptPath:string, server:string, env?:object}} p
 */
export function buildUnit({ name, mode, dir, roomId, nodePath, scriptPath, server, env = {} }) {
  const exec = [nodePath, scriptPath, mode, dir, '--room', roomId].map(quoteArg).join(' ')
  const envLines = [`CLIPSHARE_SERVER=${server}`]
  if (env.XDG_CONFIG_HOME) envLines.push(`XDG_CONFIG_HOME=${env.XDG_CONFIG_HOME}`)
  if (env.CLIPSHARE_WEB) envLines.push(`CLIPSHARE_WEB=${env.CLIPSHARE_WEB}`)
  const lang = env.LC_ALL || env.LANG
  if (lang) envLines.push(`LANG=${lang}`)
  return [
    '[Unit]',
    `Description=Clipboard Share clipshare ${mode} (${name})`,
    '',
    '[Service]',
    'Type=simple',
    `ExecStart=${exec}`,
    'Restart=always',
    'RestartSec=5',
    ...envLines.map((l) => `Environment=${quoteArg(l)}`),
    '',
    '[Install]',
    'WantedBy=default.target',
    ''
  ].join('\n')
}

function run(cmd, args, { inherit = true } = {}) {
  const r = spawnSync(cmd, args, { stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  return r
}

export function hasSystemctl() {
  const r = spawnSync('systemctl', ['--version'], { stdio: 'ignore' })
  return !r.error && r.status === 0
}

export function requireSystemctl(t) {
  if (!hasSystemctl()) throw new CliError(t('serviceNoSystemctl'), 'NO_SYSTEMCTL')
}

/** 설치된 clipshare 서비스 이름 목록 */
export function listServices(env = process.env, home = os.homedir()) {
  const dir = unitDir(env, home)
  try {
    return fs.readdirSync(dir).filter((f) => f.startsWith(UNIT_PREFIX) && f.endsWith('.service')).map((f) => f.slice(UNIT_PREFIX.length, -'.service'.length)).sort()
  } catch { return [] }
}

/** 이름이 없으면 하나뿐일 때 그것, 아니면 오류 */
export function pickService(names, query, t) {
  if (query) {
    const q = query.replace(/^clipshare-/, '').replace(/\.service$/, '')
    if (names.includes(q)) return q
    throw new CliError(`${t('serviceNone')} (${query})`, 'NO_SERVICE')
  }
  if (names.length === 1) return names[0]
  if (names.length === 0) throw new CliError(t('serviceNone'), 'NO_SERVICE')
  throw new CliError(`${t('serviceNeedName')}\n${names.map((n) => `  ${n}`).join('\n')}`, 'NEED_SERVICE')
}

export function installService({ unit, name, env = process.env, home = os.homedir(), t, out }) {
  requireSystemctl(t)
  const dir = unitDir(env, home)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, unitName(name))
  fs.writeFileSync(file, unit, { mode: 0o644 })
  out(t('serviceWrote', { file }))
  for (const args of [['--user', 'daemon-reload'], ['--user', 'enable', '--now', unitName(name)]]) {
    const r = run('systemctl', args)
    if (r.status !== 0) throw new CliError(t('serviceFail', { cmd: `systemctl ${args.join(' ')}` }), 'SYSTEMCTL')
  }
  out(t('serviceLinger'))
}

export function uninstallService({ name, env = process.env, home = os.homedir(), t, out }) {
  requireSystemctl(t)
  run('systemctl', ['--user', 'disable', '--now', unitName(name)])
  fs.rmSync(path.join(unitDir(env, home), unitName(name)), { force: true })
  run('systemctl', ['--user', 'daemon-reload'])
  out(t('serviceRemoved', { name }))
}

export function serviceStatus(name, t) {
  requireSystemctl(t)
  run('systemctl', ['--user', 'status', '--no-pager', unitName(name)])
}

export function serviceLogs(name, t) {
  const r = run('journalctl', ['--user', '-u', unitName(name), '-f'])
  if (r.error) throw new CliError(t('serviceFail', { cmd: 'journalctl' }), 'JOURNALCTL')
}

export function serviceActive(name) {
  const r = run('systemctl', ['--user', 'is-active', unitName(name)], { inherit: false })
  return (r.stdout || '').trim() || 'unknown'
}
