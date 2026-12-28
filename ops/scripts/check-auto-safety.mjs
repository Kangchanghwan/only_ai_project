#!/usr/bin/env node
// 사용법: node ops/scripts/check-auto-safety.mjs <base-ref> [head-ref]
// 허용목록(check-allowlist)은 "어느 파일"만 본다. 이 검사는 허용된 파일의 "내용"을 본다.
// 외부 글(댓글·이슈·웹페이지)에 숨은 명령을 에이전트가 따르더라도 아래는 owner 승인 없이 배포되지 않게 한다.
//   1) 실행되는 스크립트, 이벤트 속성, 지금까지 쓰지 않은 태그, 페이지 강제 이동
//   2) master에 없던 외부 주소
//   3) 이미지·영상·HTML이 아닌 새 공개 파일(.js, .svg 등)
//   4) 플레이북의 규칙 부분 (기록 칸은 ops/auto-safety.json의 playbookRecords)
// 모델이 개입하지 않는 결정론적 게이트다. 실패하면 exit 1 → pr/* 브랜치로 PR을 연다.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const HOST = 'www.clipboardapp.org'
const URL_ATTRS = new Set(['href', 'src', 'srcset', 'imagesrcset', 'action', 'formaction', 'poster', 'data', 'ping', 'xlink:href', 'background', 'cite', 'manifest'])
// 아직 안 썼어도 실행되지 않는 본문용 태그
const SAFE_TAGS = ['img', 'picture', 'source', 'b', 'i', 'small', 'mark', 'blockquote', 'hr', 'dl', 'dt', 'dd', 'caption', 'details', 'summary', 'aside', 'time', 'h4', 'sup', 'sub', 'samp', 'kbd', 'track']
const PUBLIC_EXT = /\.(html|txt|xml|png|jpe?g|webp|gif|mp4|webm|vtt)$/i

export const decodeEntities = (s) => s
  .replace(/&#x([0-9a-f]+);?/gi, (_, h) => safeChar(parseInt(h, 16)))
  .replace(/&#(\d+);?/g, (_, d) => safeChar(parseInt(d, 10)))
  .replace(/&(colon|sol|bsol|tab|newline|period|amp|quot|apos|lt|gt);/gi, (_, n) =>
    ({ colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n', period: '.', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[n.toLowerCase()])
const safeChar = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '')

// 태그를 엄격한 문법으로 읽는다. 문법에 안 맞으면 브라우저와 다르게 읽을 수 있으므로 실패로 돌린다.
export function parseTags(html) {
  const tags = [], bad = []
  for (const m of html.matchAll(/<([a-z][^\s/>]*)/gi)) {
    let i = m.index + m[0].length
    const attrs = []
    let ok = /^[a-z][a-z0-9:-]*$/i.test(m[1])
    while (ok) {
      const end = /^\s*\/?>/.exec(html.slice(i, i + 200))
      if (end) break
      const a = /\s+([a-zA-Z_:@][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y
      a.lastIndex = i
      const r = a.exec(html)
      if (!r) { ok = false; break }
      attrs.push([r[1].toLowerCase(), decodeEntities(r[2] ?? r[3] ?? r[4] ?? '')])
      i = a.lastIndex
    }
    if (ok) tags.push({ name: m[1].toLowerCase(), attrs })
    else bad.push(html.slice(m.index, m.index + 80).replace(/\s+/g, ' '))
  }
  return { tags, bad }
}

const tidy = (u) => { try { return new URL(u).href } catch { return u } }

// 본문·JSON-LD·CSS까지 포함해 글자로 적힌 주소
export function textUrls(text) {
  const t = decodeEntities(text.replace(/\\\//g, '/'))
  const found = [...t.matchAll(/https?:\/\/[^\s"'<>`)\]}\\,]+/gi)].map(m => tidy(m[0].replace(/[.:;!?]+$/, '')))
  for (const m of t.matchAll(/url\(\s*["']?(\/\/[^\s"')]+)/gi)) found.push(tidy('https:' + m[1]))
  return found
}

export function checkUrls(urls, known, ownPrefixes) {
  const errs = []
  for (const u of new Set(urls)) {
    let p
    try { p = new URL(u) } catch { errs.push(`읽을 수 없는 주소: ${u.slice(0, 120)}`); continue }
    if (p.host === HOST && /^https?:$/.test(p.protocol) && !p.username) continue
    if (known.has(p.href)) continue
    if (ownPrefixes.some(x => p.href === x || p.href.startsWith(x.endsWith('/') ? x : x + '/') || p.href.startsWith(x + '?') || p.href.startsWith(x + '#'))) continue
    errs.push(`master에 없던 외부 주소: ${p.href.slice(0, 160)}`)
  }
  return errs
}

export function attrUrls(tags) {
  const out = []
  for (const { attrs } of tags) for (const [k, v] of attrs) {
    if (!URL_ATTRS.has(k)) continue
    const parts = k.endsWith('srcset') ? v.split(',').map(s => s.trim().split(/\s+/)[0]) : [v]
    for (const raw of parts.filter(Boolean)) {
      try { out.push(new URL(raw, `https://${HOST}/`).href) } catch { out.push(raw) }
    }
  }
  return out
}

export function checkHtml(html, { known, knownTags, ownPrefixes }) {
  const errs = []
  const { tags, bad } = parseTags(html)
  for (const b of bad) errs.push(`읽을 수 없는 태그: ${b}`)
  for (const { name, attrs } of tags) {
    const get = (k) => attrs.find(a => a[0] === k)?.[1]
    if (name === 'script' && !(attrs.length === 1 && get('type') === 'application/ld+json')) errs.push('실행되는 <script>')
    if (!knownTags.has(name)) errs.push(`지금까지 쓰지 않은 태그: <${name}>`)
    if (name === 'meta' && attrs.some(a => a[0] === 'http-equiv')) errs.push('<meta http-equiv>')
    for (const [k] of attrs) if (/^on/.test(k) || k === 'srcdoc') errs.push(`실행되는 속성: ${k}`)
  }
  errs.push(...checkUrls([...attrUrls(tags), ...textUrls(html)], known, ownPrefixes))
  return [...new Set(errs)]
}

// 기록 칸을 뺀 나머지(=규칙) 줄만 남긴다. mode: all = 하위 절까지 본문 전체, table = 표 행, line:X = X로 시작하는 줄
export function ruleLines(md, records) {
  const out = []
  let mode = null, level = 0, fence = false
  for (const line of md.split('\n')) {
    const h = !fence && /^(#{1,6}) +(.*)$/.exec(line)
    if (/^\s*```/.test(line)) fence = !fence
    if (h && (mode !== 'all' || h[1].length <= level)) {
      const key = Object.keys(records).find(k => h[2].startsWith(k))
      mode = key ? records[key] : null
      level = h[1].length
      out.push(line)
      continue
    }
    if (mode === 'all') continue
    if (mode === 'table' && line.startsWith('|')) continue
    if (mode?.startsWith('line:') && line.startsWith(mode.slice(5))) continue
    if (line.trim()) out.push(line)
  }
  return out
}

export function checkPlaybook(before, after, records) {
  if (before === null) return ['새 플레이북 파일']
  if (after === null) return ['플레이북 삭제']
  const a = ruleLines(before, records), b = ruleLines(after, records)
  if (a.join('\n') === b.join('\n')) return []
  const sa = new Set(a), sb = new Set(b)
  const diff = [...b.filter(l => !sa.has(l)).map(l => '+ ' + l), ...a.filter(l => !sb.has(l)).map(l => '- ' + l)]
  return [`규칙 부분 변경:\n    ${(diff.length ? diff : ['(줄 순서 변경)']).slice(0, 5).map(l => l.slice(0, 140)).join('\n    ')}`]
}

function main(base, head) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 })
  const at = (ref, f) => { try { return execFileSync('git', ['show', `${ref}:${f}`], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return null } }
  const from = git('merge-base', base, head).trim()
  // 설정은 브랜치가 아니라 base의 것을 쓴다 (브랜치가 스스로 넓히지 못하게)
  const cfg = JSON.parse(at(base, 'ops/auto-safety.json') ?? readFileSync('ops/auto-safety.json', 'utf8'))

  const baseFiles = git('ls-tree', '-r', '--name-only', '-z', base).split('\0')
    .filter(f => /^frontend\/public\/.*\.(html|txt|xml)$|^frontend\/src\/i18n\/locales\/[^/]+\.json$/.test(f))
  const known = new Set(), knownTags = new Set(SAFE_TAGS)
  for (const f of baseFiles) {
    const body = at(base, f) ?? ''
    for (const u of textUrls(body)) known.add(u)
    if (!f.endsWith('.html')) continue
    const { tags } = parseTags(body)
    for (const t of tags) knownTags.add(t.name)
    for (const u of attrUrls(tags)) known.add(u)
  }

  const ctx = { known, knownTags, ownPrefixes: cfg.ownUrlPrefixes }
  const errors = []
  const raw = git('diff', '--raw', '--no-renames', '-z', from, head).split('\0').filter(Boolean)
  let n = 0
  for (let i = 0; i < raw.length; i += 2) {
    const [, mode, , , status] = raw[i].split(' ')
    const f = raw[i + 1]
    n++
    const add = (list) => list.forEach(e => errors.push(`${f}: ${e}`))
    if (mode === '120000' || mode === '160000') { add(['심볼릭 링크·하위 저장소']); continue }
    if (f.startsWith('ops/playbooks/')) { add(checkPlaybook(at(from, f), status === 'D' ? null : at(head, f), cfg.playbookRecords[f] ?? {})); continue }
    if (status === 'D') continue
    if (f.startsWith('frontend/public/')) {
      if (!PUBLIC_EXT.test(f)) { add(['자동 배포할 수 없는 파일 형식']); continue }
      if (f.endsWith('.html')) add(checkHtml(at(head, f), ctx))
      else if (/\.(txt|xml)$/.test(f)) add(checkUrls(textUrls(at(head, f)), known, cfg.ownUrlPrefixes))
    } else if (f.startsWith('frontend/src/i18n/locales/')) {
      const text = JSON.stringify(JSON.parse(at(head, f)))
      add(checkUrls(textUrls(text), known, cfg.ownUrlPrefixes))
      if (/javascript:/i.test(text)) add(['javascript: 주소'])
    }
  }
  if (errors.length) {
    console.log(`안전 검사 실패 ${errors.length}건 → 자동 머지 불가, pr/* 브랜치로 owner 승인을 받는다\n- ` + errors.join('\n- '))
    process.exit(1)
  }
  console.log(`안전 검사 통과: 변경 ${n}개 (기존 외부 주소 ${known.size}개 기준)`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] || 'origin/master', process.argv[3] || 'HEAD')
