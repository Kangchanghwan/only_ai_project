// @vitest-environment node
import { buildUnit, quoteArg, defaultServiceName, unitName, NAME_RE, unitDir, pickService } from '../src/service.js'
import { makeT } from '../src/messages.js'

const base = {
  name: 'docs', mode: 'sync', dir: '/home/u/내 문서', roomId: 'prv-g-0123456789abcdef01234567',
  nodePath: '/usr/bin/node', scriptPath: '/home/u/.local/bin/clipshare', server: 'https://api.example.test'
}

describe('systemd 유닛', () => {
  it('절대 경로 node + 스크립트, Restart=always, RestartSec=5, 서버 환경변수를 유지한다', () => {
    const u = buildUnit(base)
    expect(u).toContain('[Unit]')
    expect(u).toContain('[Service]')
    expect(u).toContain('[Install]\nWantedBy=default.target')
    expect(u).toContain('Restart=always')
    expect(u).toContain('RestartSec=5')
    expect(u).toContain('Environment=CLIPSHARE_SERVER=https://api.example.test')
    const exec = u.split('\n').find((l) => l.startsWith('ExecStart='))
    expect(exec).toBe('ExecStart=/usr/bin/node /home/u/.local/bin/clipshare sync /home/u/내 문서 --room prv-g-0123456789abcdef01234567'.replace('/home/u/내 문서', '"/home/u/내 문서"').replace('/home/u/내 문서', '/home/u/내 문서'))
  })

  it('공백·따옴표·% 가 있는 경로는 따옴표로 감싸고 이스케이프한다', () => {
    expect(quoteArg('/a/b')).toBe('/a/b')
    expect(quoteArg('/a b')).toBe('"/a b"')
    expect(quoteArg('/a"b')).toBe('"/a\\"b"')
    expect(quoteArg('/100%')).toBe('"/100%%"')
    expect(quoteArg('/$HOME')).toBe('"/$$HOME"')
  })

  it('모드마다 같은 이름의 명령을 쓰고, 방 비밀·입장권은 유닛에 없다', () => {
    for (const mode of ['share', 'receive', 'sync']) {
      const u = buildUnit({ ...base, mode })
      expect(u).toContain(` ${mode} `)
      expect(u).not.toMatch(/pv1\.|secret|ticket/i)
    }
  })

  it('XDG_CONFIG_HOME·LANG 은 있을 때만 넘긴다', () => {
    expect(buildUnit({ ...base, env: {} })).not.toContain('XDG_CONFIG_HOME')
    const u = buildUnit({ ...base, env: { XDG_CONFIG_HOME: '/x/cfg', LANG: 'ko_KR.UTF-8' } })
    expect(u).toContain('Environment=XDG_CONFIG_HOME=/x/cfg')
    expect(u).toContain('Environment=LANG=ko_KR.UTF-8')
  })

  it('파일 위치와 이름 규칙', () => {
    expect(unitDir({ XDG_CONFIG_HOME: '/x' }, '/h')).toBe('/h/.config/systemd/user')
    expect(unitDir({}, '/h')).toBe('/h/.config/systemd/user')
    expect(unitName('docs')).toBe('clipshare-docs.service')
    expect(NAME_RE.test('docs-1_a.b')).toBe(true)
    expect(NAME_RE.test('a b')).toBe(false)
    expect(NAME_RE.test('x'.repeat(41))).toBe(false)
    expect(defaultServiceName('sync', { name: 'My Room!', roomId: 'prv-g-abcdef0123456789abcdef01' })).toBe('sync-my-room-abcdef')
    expect(NAME_RE.test(defaultServiceName('share', { name: '한글방', roomId: 'prv-g-abcdef0123456789abcdef01' }))).toBe(true)
  })

  it('서비스가 여럿이면 이름을 요구한다', () => {
    const t = makeT('en')
    expect(pickService(['a'], undefined, t)).toBe('a')
    expect(() => pickService(['a', 'b'], undefined, t)).toThrow(/Give a name/)
    expect(pickService(['a', 'b'], 'clipshare-b.service', t)).toBe('b')
    expect(() => pickService([], undefined, t)).toThrow()
  })
})
