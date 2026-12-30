#!/usr/bin/env node
/**
 * 배포 뒤 운영 사이트 고정 시험. 매번 같은 순서로, 숫자로만 판정한다.
 *
 * 브라우저 2대가 새 그룹 방에서: 파일 50개 업로드 → 탭 복귀 5번 → 받는 쪽 새로고침 → 받기 → 삭제 → 방 나가기.
 * 거절(429)·서버 오류·화면 오류가 하나라도 있거나, 요청 수가 LIMITS를 넘으면 실패(종료 코드 1).
 * 2026-12-29 같은 요청을 되풀이해 2.4만 번 거절된 일을 배포 직후에 잡으려고 만들었다.
 *
 * 실행: npm run smoke        (GitHub Actions의 smoke 가 화면 코드 배포마다 자동으로 돌린다)
 *   SMOKE_CHROME=/path/chrome    설치된 크롬 사용 (없으면 puppeteer가 받은 것)
 *   SMOKE_CHROME_ARGS="--a --b"  크롬 옵션 추가
 *   SMOKE_OUT=dir                화면 사진을 남길 폴더
 *
 * 파일 수를 늘리지 말 것: 같은 IP를 쓰는 실제 사용자와 요청 한도(연속 240, 초당 4)를 나눠 쓴다.
 */
import puppeteer from 'puppeteer'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SITE = 'https://www.clipboardapp.org/'
const API_HOST = 'api.clipboardapp.org'
const FILES = 50
const RETURNS = 5
/** 목록을 다시 읽는 최소 간격(4초, useVisibleItems.syncFileList)보다 길게 둔다 */
const RETURN_GAP_MS = 4600
/** 파일 하나의 이름을 푸는 데 meta 1번 + unlock 1번. 여유는 재시도 몇 번만큼만 준다 */
const LIMITS = {
  uploadSender: 5, // 올린 쪽은 이름을 이미 알아 잠금 정보를 묻지 않는다
  uploadReceiver: FILES * 2 + 10,
  returns: 0, // 이미 보이는 파일은 다시 묻지 않는다
  returnLists: RETURNS + 1,
  reload: FILES * 2 + 10,
  receive: 4
}

const PREFIX = 'smoke_'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const tid = (id) => `[data-testid="${id}"]`
let failed = 0
function check(name, value, ok, want) {
  if (!ok) failed++
  console.log(`${ok ? '통과' : '실패'} | ${name} | ${value} | 기준 ${want}`)
}

async function until(fn, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true
    await wait(500)
  }
  return false
}

async function openDevice(name, url) {
  const browser = await puppeteer.launch({
    headless: process.env.SMOKE_CHROME ? true : 'shell',
    executablePath: process.env.SMOKE_CHROME || undefined,
    args: ['--no-sandbox', ...(process.env.SMOKE_CHROME_ARGS || '').split(' ').filter(Boolean)]
  })
  const page = await browser.newPage()
  const d = { name, browser, page, count: {}, bad: [], errors: [] }
  // 시험 방문이 통계에 섞이지 않게 막는다 (?internal=1 과 함께)
  const cdp = await page.createCDPSession()
  await cdp.send('Network.enable')
  await cdp.send('Network.setBlockedURLs', { urls: ['*googletagmanager*', '*google-analytics*', '*googlesyndication*', '*doubleclick*'] })
  await page.evaluateOnNewDocument(() => {
    window.__copied = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t) }, readText: async () => '' } })
  })
  page.on('pageerror', (e) => d.errors.push(String(e?.message || e).slice(0, 160)))
  page.on('response', (r) => {
    const u = new URL(r.url())
    if (u.host !== API_HOST || r.request().method() === 'OPTIONS') return
    const kind = /\/locked\/(meta|unlock)/.test(u.pathname) ? 'lock' : u.pathname.startsWith('/api/r2/files/') ? 'list' : 'other'
    d.count[kind] = (d.count[kind] || 0) + 1
    // 방·파일 id는 남기지 않는다 (공개 저장소의 실행 기록에 보인다)
    if (r.status() >= 400) d.bad.push(`${r.status()} ${u.pathname.split('/').filter((p) => /^[a-z][a-z0-9-]*$/.test(p) && !/^(room|prv)-|[0-9a-f]{12}/.test(p)).join('/')}`)
  })
  d.take = () => { const c = d.count; d.count = {}; return { lock: 0, list: 0, ...c } }
  d.click = async (id) => {
    await page.waitForSelector(tid(id), { timeout: 15000 })
    await page.$eval(tid(id), (e) => e.click())
  }
  d.names = () => page.$$eval(tid('locked-name'), (els, p) => els.filter((e) => e.textContent.trim().startsWith(p)).length, PREFIX)
  d.enterRoom = async () => {
    await page.waitForSelector(tid('private-tab-option'), { timeout: 20000 })
    await page.$eval(tid('private-tab-option'), (e) => e.click())
  }
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(url, { waitUntil: 'load', timeout: 60000 })
  await wait(4000)
  return d
}

/** 사용자처럼 모두 선택 → 삭제 → 확인 */
async function deleteByButton(d) {
  await d.click('select-all')
  await d.click('delete-selected')
  await d.click('confirm-ok')
  return until(async () => (await d.names()) === 0, 60000)
}

/** 중간에 실패했을 때의 정리용: 화면을 거치지 않고 이 방의 파일을 모두 지운다 → 남은 수 */
const deleteAll = (d) => d.page.evaluate(async () => {
  const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia
  const s = [...pinia._s.values()].find((x) => x.fileManager)
  for (const f of [...s.visibleFiles]) await s.fileManager.deleteFile(f.roomId, f.name).catch(() => {})
  return s.visibleFiles.length
})

async function leave(d) {
  await d.click('private-menu')
  await d.click('private-leave')
  await d.click('private-leave-ok')
  return until(async () => !(await d.page.$(tid('private-tab-option'))), 8000)
}

const dir = await mkdtemp(join(tmpdir(), 'cs-smoke-'))
const paths = []
for (let i = 1; i <= FILES; i++) {
  const p = join(dir, `${PREFIX}${String(i).padStart(2, '0')}.txt`)
  await writeFile(p, `smoke ${i} ${Date.now()} ${Math.random()}\n`) // 내용이 같으면 중복으로 건너뛴다
  paths.push(p)
}

let a, b
let inRoom = false
try {
  a = await openDevice('보내는 쪽', `${SITE}?internal=1`)
  console.log('번들', await a.page.evaluate(() => document.querySelector('script[type=module][src*=index]')?.getAttribute('src')))
  await a.click('group-create')
  await a.page.waitForSelector(tid('room-add-name'))
  await a.page.type(tid('room-add-name'), 'smoke')
  await a.click('room-add-create')
  await a.page.waitForSelector(tid('group-invite-copy'), { timeout: 20000 })
  inRoom = true
  // 초대 링크가 만들어지기 전에 누르면 아무것도 복사되지 않는다: 복사될 때까지 누른다
  await until(async () => {
    await a.click('group-invite-copy')
    await wait(500)
    return a.page.evaluate(() => window.__copied.some((t) => t.startsWith('http')))
  }, 20000)
  const link = await a.page.evaluate(() => window.__copied.findLast((t) => t.startsWith('http')))
  if (!link) throw new Error('초대 링크를 복사하지 못함')
  await a.click('group-invite-close')
  b = await openDevice('받는 쪽', link)
  await b.click('group-join-confirm')
  await b.page.waitForSelector(tid('private-tab-option'), { timeout: 20000 })
  await wait(2000)

  a.take(); b.take()
  await (await a.page.$(tid('file-input'))).uploadFile(...paths)
  await until(async () => (await a.names()) === FILES && (await b.names()) === FILES, 120000)
  await wait(4000) // 올린 직후의 목록 다시 읽기까지 센다
  let ca = a.take(); let cb = b.take()
  check('업로드 뒤 이름이 보이는 파일(보내는 쪽)', await a.names(), (await a.names()) === FILES, FILES)
  check('업로드 뒤 이름이 보이는 파일(받는 쪽)', await b.names(), (await b.names()) === FILES, FILES)
  check('업로드 중 잠금 조회(보내는 쪽)', ca.lock, ca.lock <= LIMITS.uploadSender, `${LIMITS.uploadSender} 이하`)
  check('업로드 중 잠금 조회(받는 쪽)', cb.lock, cb.lock <= LIMITS.uploadReceiver, `${LIMITS.uploadReceiver} 이하`)

  for (let i = 0; i < RETURNS; i++) {
    for (const d of [a, b]) await d.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await wait(RETURN_GAP_MS)
  }
  ca = a.take(); cb = b.take()
  check(`탭 복귀 ${RETURNS}번 잠금 조회(두 기기)`, ca.lock + cb.lock, ca.lock + cb.lock <= LIMITS.returns, LIMITS.returns)
  check(`탭 복귀 ${RETURNS}번 목록 조회(기기별 최대)`, Math.max(ca.list, cb.list), Math.max(ca.list, cb.list) <= LIMITS.returnLists, `${LIMITS.returnLists} 이하`)

  await b.page.reload({ waitUntil: 'load' })
  await wait(4000)
  await b.enterRoom()
  await until(async () => (await b.names()) === FILES, 60000)
  cb = b.take()
  check('새로고침 뒤 이름이 보이는 파일', await b.names(), (await b.names()) === FILES, FILES)
  check('새로고침 잠금 조회', cb.lock, cb.lock <= LIMITS.reload, `${LIMITS.reload} 이하`)
  if (process.env.SMOKE_OUT) {
    await mkdir(process.env.SMOKE_OUT, { recursive: true })
    await b.page.screenshot({ path: join(process.env.SMOKE_OUT, 'receiver.png') })
  }

  await b.click('locked-open')
  const saved = await until(async () => !!(await b.page.$(`${tid('locked-saved-label')},${tid('locked-saved-check')}`)), 15000)
  cb = b.take()
  check('받기', saved ? '저장됨' : '안 됨', saved && !(await b.page.$(tid('locked-password-sheet'))), '비밀번호 없이 저장됨')
  check('받기 잠금 조회', cb.lock, cb.lock <= LIMITS.receive, `${LIMITS.receive} 이하`)

  await deleteByButton(a)
  check('삭제 뒤 남은 파일(보내는 쪽)', await a.names(), (await a.names()) === 0, 0)
  const gone = await until(async () => (await b.names()) === 0, 15000)
  check('삭제가 받는 쪽에 반영', gone ? '반영됨' : '남아 있음', gone, '반영됨')
} catch (e) {
  check('끝까지 진행', String(e?.message || e).slice(0, 200), false, '오류 없음')
} finally {
  // 중간에 실패해도 시험 파일과 방을 남기지 않는다
  if (a && inRoom) {
    const left = await deleteAll(a).catch(() => -1)
    if (left !== 0) check('시험 파일 정리', left, false, '0개 남음')
  }
  for (const d of [b, a]) {
    if (!d) continue
    if (await d.page.$(tid('private-tab-option')).catch(() => null)) {
      const ok = await leave(d).catch(() => false)
      check(`방 나가기(${d.name})`, ok ? '나감' : '안 됨', ok, '나감')
    }
    check(`거절·서버 오류(${d.name})`, d.bad.length ? `${d.bad.length}건: ${[...new Set(d.bad)].slice(0, 5).join(', ')}` : 0, d.bad.length === 0, 0)
    check(`화면 오류(${d.name})`, d.errors.length ? d.errors.slice(0, 3).join(' / ') : 0, d.errors.length === 0, 0)
    await d.browser.close().catch(() => {})
  }
  await rm(dir, { recursive: true, force: true })
}
console.log(failed ? `\n결과: 실패 ${failed}개` : '\n결과: 모두 통과')
process.exit(failed ? 1 : 0)
