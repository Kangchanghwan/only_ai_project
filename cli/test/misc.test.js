// @vitest-environment node
import { parseArgs, UsageError } from '../src/args.js'
import { makeT, detectLang, DICTS } from '../src/messages.js'
import { selectRows, rowPath } from '../src/select.js'
import { senderName } from '../src/names.js'
import { userAgentOf } from '../src/ua.js'
import { resolveServer } from '../src/server.js'
import { isCopyOfOther } from '../../frontend/src/utils/folderDedupe.js'

describe('인자 해석', () => {
  it('명령·위치 인자·옵션을 나눈다', () => {
    const r = parseArgs(['get', 'a b.txt', '2', '-o', '/tmp/x', '--room=집', '--json', '--all'])
    expect(r.cmd).toBe('get')
    expect(r.args).toEqual(['a b.txt', '2'])
    expect(r.flags).toMatchObject({ output: '/tmp/x', room: '집', json: true, all: true })
  })
  it('- 는 위치 인자, -- 뒤는 전부 위치 인자, 모르는 옵션·값 없는 옵션은 오류', () => {
    expect(parseArgs(['send', '-']).args).toEqual(['-'])
    expect(parseArgs(['text', '--', '--json']).args).toEqual(['--json'])
    expect(() => parseArgs(['ls', '--nope'])).toThrow(UsageError)
    expect(() => parseArgs(['ls', '--room'])).toThrow(UsageError)
  })
})

describe('메시지 언어', () => {
  it('LC_ALL 이 우선, ko 로 시작하면 한국어, 아니면 영어', () => {
    expect(detectLang({ LANG: 'ko_KR.UTF-8' })).toBe('ko')
    expect(detectLang({ LC_ALL: 'en_US.UTF-8', LANG: 'ko_KR.UTF-8' })).toBe('en')
    expect(detectLang({ LC_ALL: 'ko', LANG: 'en_US' })).toBe('ko')
    expect(detectLang({})).toBe('en')
    expect(detectLang({ LANG: 'C' })).toBe('en')
  })
  it('두 언어의 키가 같고, 자리표시자를 채운다', () => {
    expect(Object.keys(DICTS.ko).sort()).toEqual(Object.keys(DICTS.en).sort())
    expect(makeT('ko')('joinOk', { name: '집' })).toBe('들어갔습니다: 집')
    expect(makeT('en')('joinOk', { name: 'Home' })).toBe('Joined: Home')
  })
})

describe('받을 파일 고르기', () => {
  const rows = [
    { id: 'i1', name: 'a.txt', folderPath: ['docs'] },
    { id: 'i2', name: 'b.txt' },
    { id: 'i3', name: 'a.txt' }
  ]
  it('번호(1부터)·이름·폴더 경로·ID 로 고르고, 같은 이름은 모두', () => {
    expect(selectRows(rows, ['2'], false).picked).toEqual([rows[1]])
    expect(selectRows(rows, ['a.txt'], false).picked).toEqual([rows[0], rows[2]])
    expect(selectRows(rows, ['docs/a.txt'], false).picked).toEqual([rows[0]])
    expect(selectRows(rows, ['i3'], false).picked).toEqual([rows[2]])
    expect(selectRows(rows, ['9', '없음'], false).missing).toEqual(['9', '없음'])
    expect(selectRows(rows, [], true).picked).toBe(rows)
    expect(rowPath(rows[0])).toBe('docs/a.txt')
  })
})

describe('보낸 기기 이름', () => {
  const sender = { identity: { adj: 0, animal: 0 }, deviceLabel: 'linux', browser: 'Unknown', model: 'Linux 터미널' }
  it('웹과 같은 낱말로 "형용사 동물 · 기기" 를 만든다', () => {
    expect(senderName(sender, 'ko')).toBe('졸린 판다 · Linux 터미널')
    expect(senderName({ ...sender, model: 'Linux terminal' }, 'en')).toBe('Sleepy Panda · Linux terminal')
    expect(senderName({ ...sender, deviceLabel: 'mac', model: undefined }, 'en')).toBe('Sleepy Panda · Mac')
    expect(senderName(null)).toBe('')
  })
  it('접속 UA 는 리눅스로 읽히게 만든다', () => {
    expect(userAgentOf('linux')).toContain('X11; Linux')
    expect(userAgentOf('linux')).toContain('clipshare-cli/')
  })
})

describe('서버 주소', () => {
  it('--server → 환경변수 → 기본값', () => {
    expect(resolveServer({}, {})).toBe('https://api.clipboardapp.org')
    expect(resolveServer({}, { CLIPSHARE_SERVER: 'http://127.0.0.1:3001/' })).toBe('http://127.0.0.1:3001')
    expect(resolveServer({ server: 'https://x.test' }, { CLIPSHARE_SERVER: 'http://y' })).toBe('https://x.test')
    expect(() => resolveServer({ server: 'ftp://x' }, {})).toThrow(UsageError)
  })
})

describe('폴더 중복 건너뛰기 규칙 (PR #161 그대로)', () => {
  const ctx = (extra = {}) => ({ folderId: 'me', root: 'docs', relPath: 'docs/f.txt', relOf: new Map([['id1', 'f.txt']]), ...extra })
  it('다른 출처와 내용이 같으면 사본', () => {
    expect(isCopyOfOther({ fileName: 'z', folderId: 'other' }, ctx())).toBe(true)
    expect(isCopyOfOther({ fileName: 'z', folderId: null }, ctx())).toBe(true)
  })
  it('내 폴더의 같은 파일이 받기 경로 모양(<루트>/<원래 경로>)이면 사본, 그냥 폴더 안 중복이면 아니다', () => {
    expect(isCopyOfOther({ fileName: 'id1', folderId: 'me' }, ctx())).toBe(true)
    expect(isCopyOfOther({ fileName: 'id1', folderId: 'me' }, ctx({ relPath: 'copy/f.txt' }))).toBe(false)
    expect(isCopyOfOther({ fileName: 'id1', folderId: 'me' }, ctx({ relPath: 'f.txt' }))).toBe(false)
    expect(isCopyOfOther({ fileName: 'nope', folderId: 'me' }, ctx())).toBe(false)
  })
})
