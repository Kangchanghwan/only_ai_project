// @vitest-environment node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { main } from '../src/main.js'
import { parseArgs } from '../src/args.js'

const installSh = new URL('../install.sh', import.meta.url).pathname

describe('install.sh 코드 인자', () => {
  it('문법이 맞다', () => {
    expect(spawnSync('sh', ['-n', installSh]).status).toBe(0)
  })
  it('코드 형식이 아니면 설치 전에 종료 코드 2로 거절한다 (sh -s <코드> 와 같은 전달 방식)', () => {
    for (const bad of ['12-34', 'abcd-efgh', '1234567', '1704-23111', '--help']) {
      const r = spawnSync('sh', ['-s', '--', bad], { input: fs.readFileSync(installSh), encoding: 'utf8', env: { ...process.env, LANG: 'en_US.UTF-8', CLIPSHARE_BIN_DIR: path.join(os.tmpdir(), 'never-installed') } })
      expect(r.status, bad).toBe(2)
      expect(r.stderr, bad).toContain('8 digits')
    }
  })
})

describe('join-code·시작 안내', () => {
  const run = async (argv, env = {}) => {
    const out = []; const err = []
    const code = await main(argv, { XDG_CONFIG_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'cs-unit-')), LANG: 'en_US.UTF-8', ...env }, { out: (s) => out.push(s), err: (s) => err.push(s) })
    return { code, out: out.join('\n'), err: err.join('\n') }
  }
  it('join-code 는 하이픈 있는 숫자도, 공백으로 나뉜 숫자도 인자로 받는다', () => {
    expect(parseArgs(['join-code', '1704-2311']).args).toEqual(['1704-2311'])
    expect(parseArgs(['join-code', '1704', '2311']).args.join(' ')).toBe('1704 2311')
  })
  it('코드 형식이 틀리면 서버에 붙기 전에 안내하고 1을 돌려준다', async () => {
    for (const bad of [[], ['12'], ['4829-1376'], ['abcd-efgh']]) {
      const r = await run(['join-code', ...bad])
      expect(r.code).toBe(1)
      expect(r.err).toContain('00 to 23')
    }
  })
  it('인자 없이 실행하면 방 상태와 다음에 칠 명령을 보여 주고 0을 돌려준다', async () => {
    const r = await run([])
    expect(r.code).toBe(0)
    expect(r.out).toContain('join-code')
    expect(r.out).toContain('clipshare send')
    expect(r.out).toContain('clipshare ls')
    const ko = await run([], { LANG: 'ko_KR.UTF-8' })
    expect(ko.out).toContain('저장된 방이 없습니다')
  })
  it('--help 는 join-code 를 설명한다', async () => {
    const r = await run(['--help'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('join-code <code>')
  })
})
