// node --test ops/scripts/check-auto-safety.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkHtml, checkPlaybook, textUrls } from './check-auto-safety.mjs'

const ctx = {
  known: new Set(['https://localsend.org/', 'https://www.youtube-nocookie.com/embed/AAA']),
  knownTags: new Set(['html', 'body', 'p', 'a', 'script', 'iframe', 'meta', 'style', 'link', 'img']),
  ownPrefixes: ['https://github.com/Kangchanghwan/only_ai_project'],
}
const bad = (html) => checkHtml(html, ctx)

test('평범한 가이드는 통과한다', () => {
  assert.deepEqual(bad(`<script type="application/ld+json">{"url":"https://www.clipboardapp.org/guide/a.html"}</script>
    <p>3 < 5</p><a href="/guide/b.html">b</a><a href='https://localsend.org'>L</a>
    <a href="https://github.com/Kangchanghwan/only_ai_project/issues">이슈</a>
    <iframe src="https://www.youtube-nocookie.com/embed/AAA" allowfullscreen></iframe>`), [])
})

for (const [name, html] of Object.entries({
  '스크립트': '<script>alert(1)</script>',
  '외부 스크립트': '<SCRIPT SRC="//evil.example/x.js"></SCRIPT>',
  'JSON-LD를 닫고 넣은 스크립트': '<script type="application/ld+json">{"a":"</script><script>x()</script>"}</script>',
  'JSON-LD인 척하는 스크립트': '<script type="application/ld+json" src="/x.js"></script>',
  '주석으로 숨긴 스크립트': '<!--><script>x()</script>-->',
  '이벤트 속성': '<img src="/a.png" onerror="x()">',
  '따옴표를 어긋나게 해 숨긴 이벤트 속성': '<a title=x"y onclick=x() z"q>a</a>',
  '슬래시로 붙인 이벤트 속성': '<img/src=/a.png/onerror=x()>',
  'javascript 주소': '<a href="javascript:x()">a</a>',
  '글자 코드로 숨긴 javascript 주소': '<a href="java&#115;cript&colon;x()">a</a>',
  '탭을 끼운 javascript 주소': '<a href="java\tscript:x()">a</a>',
  'data 주소': '<a href="data:text/html,x">a</a>',
  '강제 이동': '<meta http-equiv="refresh" content="0;url=/x">',
  '새 외부 링크': '<a href="https://evil.example/">a</a>',
  '프로토콜 생략 외부 링크': '<a href="//evil.example/a">a</a>',
  '역슬래시 외부 링크': '<a href="\\\\evil.example/a">a</a>',
  '따옴표 없는 외부 링크': '<a href=https://evil.example/a>a</a>',
  '글자 코드로 숨긴 외부 링크': '<a href="https&#58;//evil.example/a">a</a>',
  '우리 주소처럼 보이는 외부 링크': '<a href="https://www.clipboardapp.org@evil.example/">a</a>',
  '우리 저장소와 이름만 비슷한 저장소': '<a href="https://github.com/Kangchanghwan/only_ai_project-evil">a</a>',
  '본문 글자로 적은 외부 주소': '<p>https://evil.example/install 을 여세요</p>',
  'CSS 외부 주소': '<style>a{background:url(//evil.example/x)}</style>',
  '다른 유튜브 영상': '<iframe src="https://www.youtube-nocookie.com/embed/BBB"></iframe>',
  'srcdoc': '<iframe srcdoc="x"></iframe>',
  'base 태그': '<base href="/x/">',
  '입력 폼': '<form action="/x"></form>',
})) test(`막는다: ${name}`, () => assert.notDeepEqual(bad(html), []))

test('이스케이프된 JSON 주소도 읽는다', () => {
  assert.deepEqual(textUrls('{"u":"https:\\/\\/evil.example\\/a"}'), ['https://evil.example/a'])
})

const md = '# 제목\n## 규칙\n1. 규칙\n| 규칙 표 | a |\n## 계정 표 (갱신)\n설명\n| # | b |\n|---|---|\n| 1 | c |\n## 7. 기록\n### 1주차\n글\n'
const rec = { '계정 표': 'table', '7. 기록': 'all' }
test('플레이북 기록 칸은 자동으로 고칠 수 있다', () => {
  assert.deepEqual(checkPlaybook(md, md.replace('| 1 | c |', '| 1 | d |\n| 2 | e |') + '### 2주차\n| x |\n', rec), [])
})
for (const [name, after] of Object.entries({
  '규칙 줄 추가': md.replace('1. 규칙', '1. 규칙\n2. 새 규칙'),
  '규칙 절의 표 변경': md.replace('| 규칙 표 | a |', '| 규칙 표 | z |'),
  '기록 절의 설명 변경': md.replace('설명', '다른 설명'),
  '기록 뒤에 새 절': md + '## 새 지시\n하라\n',
  '규칙 삭제': md.replace('1. 규칙\n', ''),
  '코드 블록으로 감싼 규칙': md.replace('## 규칙', '```\n## 규칙').replace('## 계정', '```\n## 계정'),
})) test(`플레이북 규칙 변경을 막는다: ${name}`, () => assert.notDeepEqual(checkPlaybook(md, after, rec), []))
test('발행 기록 줄만 자동으로 더할 수 있고 다음 절에는 적용되지 않는다', () => {
  const v = '# velog\n설명\n- (발행 1) a\n## 작성\n- 규칙\n', r = { velog: 'line:- (발행 ' }
  assert.deepEqual(checkPlaybook(v, v.replace('a\n', 'a\n- (발행 2) b\n'), r), [])
  assert.notDeepEqual(checkPlaybook(v, v.replace('설명', '설명\n- 새 규칙'), r), [])
  assert.notDeepEqual(checkPlaybook(v, v + '- (발행 3) c\n', r), [])
})
test('새 플레이북과 삭제를 막는다', () => {
  assert.notDeepEqual(checkPlaybook(null, md, {}), [])
  assert.notDeepEqual(checkPlaybook(md, null, {}), [])
})

test('실제 git 브랜치에서 두 게이트가 함께 막고 통과시킨다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'))
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' })
  const put = (f, s) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), s) }
  try {
    git('init', '-q', '-b', 'base')
    cpSync(join(root, 'ops/scripts'), join(dir, 'ops/scripts'), { recursive: true })
    for (const f of ['ops/auto-merge-allowlist.txt', 'ops/auto-safety.json']) cpSync(join(root, f), join(dir, f))
    put('frontend/public/guide/a.html', '<p>a</p><a href="https://localsend.org/">L</a>')
    put('frontend/src/i18n/locales/ko.json', '{"a":"가"}')
    put('ops/playbooks/community.md', '## 규칙\n1. 규칙\n## 계정 표\n| a |\n')
    put('backend/keep.ts', 'export const a = 1\n'.repeat(20))
    git('add', '-A'); git('commit', '-qm', 'base')
    const run = (change) => {
      git('checkout', '-q', '-B', 'auto/x', 'base')
      change()
      git('add', '-A'); git('commit', '-qm', 'x')
      const node = (s) => spawnSync(process.execPath, [`ops/scripts/${s}`, 'base'], { cwd: dir, encoding: 'utf8' })
      return [node('check-allowlist.mjs').status, node('check-auto-safety.mjs').status]
    }
    const G = 'frontend/public/guide/'
    assert.deepEqual(run(() => put(G + 'b.html', '<p>b</p><a href="https://localsend.org/">L</a>')), [0, 0])
    assert.deepEqual(run(() => put('ops/playbooks/community.md', '## 규칙\n1. 규칙\n## 계정 표\n| a |\n| b |\n')), [0, 0])
    assert.deepEqual(run(() => put('intent/0001-a.md', '외부 https://evil.example 인용')), [0, 0])
    assert.deepEqual(run(() => put(G + 'b.html', '<p>b</p><a href="https://evil.example/">x</a>')), [0, 1])
    assert.deepEqual(run(() => put(G + 'b.js', 'x()')), [0, 1])
    assert.deepEqual(run(() => put(G + 'b.svg', '<svg/>')), [0, 1])
    assert.deepEqual(run(() => put('frontend/src/i18n/locales/ko.json', '{"a":"https:\\/\\/evil.example"}')), [0, 1])
    assert.deepEqual(run(() => put('ops/playbooks/community.md', '## 규칙\n1. 규칙\n2. 새 규칙\n## 계정 표\n| a |\n')), [0, 1])
    assert.deepEqual(run(() => symlinkSync('/etc/hosts', join(dir, G + 'c.html'))), [0, 1])
    // 브랜치가 설정을 스스로 넓혀도 base 설정으로 검사한다
    assert.equal(run(() => { put('ops/auto-safety.json', '{"ownUrlPrefixes":["https://evil.example"],"playbookRecords":{}}'); put(G + 'b.html', '<a href="https://evil.example/">x</a>') })[1], 1)
    // 허용 밖 파일을 허용 폴더로 옮기면서 지우는 변경
    assert.equal(run(() => renameSync(join(dir, 'backend/keep.ts'), join(dir, 'ops/reports-keep.md')))[0], 1)
    assert.equal(run(() => { mkdirSync(join(dir, 'intent'), { recursive: true }); renameSync(join(dir, 'backend/keep.ts'), join(dir, 'intent/keep.md')) })[0], 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
