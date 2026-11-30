/**
 * 설정 저장소: ${XDG_CONFIG_HOME:-~/.config}/clipshare/ (디렉터리 700, 파일 600).
 *  - config.json   기기 ID, 서버(선택), 이름표
 *  - rooms.json    저장된 그룹 방 (방 비밀·장기 입장권)
 *  - state/        폴더 공유·받기 진행 기록
 * 방 비밀·입장권은 이 파일 밖으로 나가지 않는다 (로그·오류·--json 출력 금지).
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID, createHash } from 'node:crypto'

export const DIR_MODE = 0o700
export const FILE_MODE = 0o600
export const MAX_ROOMS = 10

export function configDirOf(env = process.env, home = os.homedir()) {
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'clipshare')
}

/** 디렉터리를 700 으로 만든다(이미 있으면 권한을 바로잡는다) */
export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE })
  try { fs.chmodSync(dir, DIR_MODE) } catch { /* 소유자가 아니면 그대로 */ }
}

/** 임시 파일에 600 으로 쓴 뒤 바꿔치기한다 (쓰다 끊겨도 반쯤 쓴 파일이 남지 않는다) */
export function writeSecure(file, text) {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, text, { mode: FILE_MODE })
  try { fs.chmodSync(tmp, FILE_MODE) } catch { /* ignore */ }
  fs.renameSync(tmp, file)
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

export class Config {
  /** @param {string} [dir] */
  constructor(dir = configDirOf()) {
    this.dir = dir
    this.file = path.join(dir, 'config.json')
    this.roomsFile = path.join(dir, 'rooms.json')
    ensureDir(dir)
    this.data = readJson(this.file, {})
    if (typeof this.data !== 'object' || !this.data) this.data = {}
    if (!DEVICE_ID_RE.test(this.data.deviceId || '')) {
      this.data.deviceId = randomUUID()
      this.saveConfig()
    }
    const r = readJson(this.roomsFile, { rooms: [] })
    this.rooms = Array.isArray(r?.rooms) ? r.rooms.filter((x) => x && typeof x.roomId === 'string' && typeof x.secret === 'string') : []
    // 파일 권한이 느슨하면 바로잡는다
    for (const f of [this.file, this.roomsFile]) { try { if (fs.existsSync(f)) fs.chmodSync(f, FILE_MODE) } catch { /* ignore */ } }
  }

  get deviceId() { return this.data.deviceId }
  get identity() { return this.data.identity || null }

  saveConfig() { writeSecure(this.file, JSON.stringify(this.data, null, 2)) }
  saveRooms() { writeSecure(this.roomsFile, JSON.stringify({ rooms: this.rooms }, null, 2)) }

  setIdentity(identity) {
    if (!identity || !Number.isInteger(identity.adj) || !Number.isInteger(identity.animal)) return
    const next = { adj: identity.adj, animal: identity.animal }
    if (this.data.identity?.adj === next.adj && this.data.identity?.animal === next.animal) return
    this.data.identity = next
    this.saveConfig()
  }

  findRoom(roomId) { return this.rooms.find((r) => r.roomId === roomId) }

  upsertRoom(room) {
    const i = this.rooms.findIndex((r) => r.roomId === room.roomId)
    if (i >= 0) this.rooms[i] = { ...this.rooms[i], ...room }
    else this.rooms.push(room)
    this.saveRooms()
  }

  updateTicket(roomId, ticket) {
    const r = this.findRoom(roomId)
    if (!r || typeof ticket !== 'string' || !ticket || r.ticket === ticket) return
    r.ticket = ticket
    this.saveRooms()
  }

  removeRoom(roomId) {
    const before = this.rooms.length
    this.rooms = this.rooms.filter((r) => r.roomId !== roomId)
    if (this.rooms.length !== before) this.saveRooms()
  }

  /** 폴더 공유·받기 기록 파일 경로 (방+폴더마다 하나) */
  statePath(kind, roomId, absDir) {
    const id = createHash('sha256').update(`${kind}\0${roomId}\0${absDir}`).digest('hex').slice(0, 20)
    return path.join(this.dir, 'state', `${kind}-${id}.json`)
  }

  loadState(file) {
    const s = readJson(file, null)
    return s && s.v === 1 ? s : null
  }

  saveState(file, state) { writeSecure(file, JSON.stringify({ v: 1, ...state })) }
}
