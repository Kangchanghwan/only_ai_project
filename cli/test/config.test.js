// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Config, configDirOf } from '../src/config.js'

let tmp
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-cfg-')) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const mode = (p) => fs.statSync(p).mode & 0o777

describe('설정 저장', () => {
  it('XDG_CONFIG_HOME 이 있으면 그 아래 clipshare, 없으면 ~/.config/clipshare', () => {
    expect(configDirOf({ XDG_CONFIG_HOME: '/x/cfg' }, '/home/u')).toBe('/x/cfg/clipshare')
    expect(configDirOf({}, '/home/u')).toBe('/home/u/.config/clipshare')
  })

  it('디렉터리는 700, 파일은 600 으로 만든다', () => {
    const dir = path.join(tmp, 'clipshare')
    const c = new Config(dir)
    c.upsertRoom({ roomId: 'prv-g-0123456789abcdef01234567', name: 'a', secret: 'S', ticket: 'T' })
    c.setIdentity({ adj: 1, animal: 2 })
    expect(mode(dir)).toBe(0o700)
    expect(mode(path.join(dir, 'config.json'))).toBe(0o600)
    expect(mode(path.join(dir, 'rooms.json'))).toBe(0o600)
    c.saveState(c.statePath('share', 'r', '/d'), { x: 1 })
    expect(mode(path.join(dir, 'state'))).toBe(0o700)
    expect(mode(c.statePath('share', 'r', '/d'))).toBe(0o600)
  })

  it('느슨한 권한으로 만들어진 파일·폴더도 다시 열면 바로잡는다', () => {
    const dir = path.join(tmp, 'clipshare')
    fs.mkdirSync(dir, { mode: 0o755 })
    fs.writeFileSync(path.join(dir, 'rooms.json'), JSON.stringify({ rooms: [] }), { mode: 0o644 })
    new Config(dir)
    expect(mode(dir)).toBe(0o700)
    expect(mode(path.join(dir, 'rooms.json'))).toBe(0o600)
  })

  it('기기 ID 는 처음 한 번 만들어 계속 쓴다', () => {
    const dir = path.join(tmp, 'clipshare')
    const a = new Config(dir).deviceId
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/)
    expect(new Config(dir).deviceId).toBe(a)
  })

  it('방 저장·입장권 갱신·삭제, 깨진 파일은 빈 목록', () => {
    const dir = path.join(tmp, 'clipshare')
    const c = new Config(dir)
    c.upsertRoom({ roomId: 'prv-g-0123456789abcdef01234567', name: 'a', secret: 'S', ticket: 'T1' })
    c.updateTicket('prv-g-0123456789abcdef01234567', 'T2')
    expect(new Config(dir).findRoom('prv-g-0123456789abcdef01234567').ticket).toBe('T2')
    c.removeRoom('prv-g-0123456789abcdef01234567')
    expect(new Config(dir).rooms).toEqual([])
    fs.writeFileSync(path.join(dir, 'rooms.json'), '{깨짐')
    expect(new Config(dir).rooms).toEqual([])
  })

  it('이름표는 adj·animal 만 저장한다', () => {
    const dir = path.join(tmp, 'clipshare')
    const c = new Config(dir)
    c.setIdentity({ adj: 3, animal: 4, suffix: 9, extra: 'x' })
    expect(new Config(dir).identity).toEqual({ adj: 3, animal: 4 })
  })
})
