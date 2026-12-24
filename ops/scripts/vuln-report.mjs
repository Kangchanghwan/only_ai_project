#!/usr/bin/env node
// Security 탭의 열린 취약점을 라이브러리별로 묶어 중요도 순으로 출력한다.
// 순서: 실제 공격에 쓰이는가(CISA KEV) → 외부에서 닿는가(ops/security/exposure.json) → 등급
// 사용: node ops/scripts/vuln-report.mjs [--state 파일]
//   --state 를 주면 지난번에 없던 라이브러리·취약점에 [새로]를 붙이고, 새 항목이 없으면 "새 취약점 없음"을 첫 줄에 쓴다.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = 'Kangchanghwan/only_ai_project'
const KEV_URL = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json'
const EXPOSURE_ORDER = { public: 0, unknown: 1, internal: 2, none: 3 }
const EXPOSURE_LABEL = { public: '외부에서 닿음', unknown: '닿는지 확인 필요', internal: '외부에서 안 닿음', none: '해당 기능 안 씀' }
const SEVERITY = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']

/** Trivy SARIF 메시지("Package: x\nInstalled Version: y ...")에서 값을 꺼낸다 */
export function parseAlert(alert) {
  const text = alert.most_recent_instance?.message?.text ?? ''
  const pick = (key) => text.match(new RegExp(`^${key}: *(.*)$`, 'm'))?.[1]?.trim() ?? ''
  const severity = pick('Severity').toUpperCase()
  return {
    number: alert.number,
    cve: alert.rule?.id ?? '',
    area: alert.most_recent_instance?.category ?? '',
    pkg: pick('Package'),
    installed: pick('Installed Version'),
    fixed: pick('Fixed Version'),
    severity: SEVERITY.includes(severity) ? severity : 'UNKNOWN',
  }
}

export function groupAndSort(alerts, { kev, exposure }) {
  const groups = new Map()
  for (const a of alerts) {
    const key = `${a.area}/${a.pkg}`
    const known = exposure[a.area]?.[a.pkg]
    const g = groups.get(key) ?? {
      key, area: a.area, pkg: a.pkg, installed: new Set(), cves: new Set(), numbers: [], kev: false, fixable: false,
      severity: 'UNKNOWN', exposure: known?.exposure ?? 'unknown', reason: known?.reason ?? '',
    }
    g.installed.add(a.installed)
    g.cves.add(a.cve)
    g.numbers.push(a.number)
    g.kev ||= kev.has(a.cve)
    g.fixable ||= Boolean(a.fixed)
    if (SEVERITY.indexOf(a.severity) < SEVERITY.indexOf(g.severity)) g.severity = a.severity
    groups.set(key, g)
  }
  return [...groups.values()].sort((x, y) =>
    Number(y.kev) - Number(x.kev) ||
    EXPOSURE_ORDER[x.exposure] - EXPOSURE_ORDER[y.exposure] ||
    SEVERITY.indexOf(x.severity) - SEVERITY.indexOf(y.severity) ||
    y.cves.size - x.cves.size ||
    x.key.localeCompare(y.key))
}

function gh(path) {
  const bin = existsSync('/opt/homebrew/bin/gh') ? '/opt/homebrew/bin/gh' : 'gh'
  return JSON.parse(execFileSync(bin, ['api', '--paginate', '--slurp', path], { encoding: 'utf8', maxBuffer: 1 << 28 })).flat()
}

async function main() {
  const i = process.argv.indexOf('--state')
  const stateFile = i > 0 ? process.argv[i + 1] : null
  // 검사 자체가 멈췄는데 "없음"으로 보고하지 않도록 마지막 성공 시각을 먼저 본다
  const last = gh(`repos/${REPO}/code-scanning/analyses?ref=refs/heads/master&tool_name=Trivy&per_page=1`)[0]
  const hours = last ? (Date.now() - Date.parse(last.created_at)) / 36e5 : Infinity
  if (hours > 48) {
    console.log(`검사 멈춤: 마지막 검사가 ${last ? last.created_at : '없음'}. GitHub Actions의 vuln-scan을 확인한다.`)
    process.exitCode = 1
    return
  }
  const alerts = gh(`repos/${REPO}/code-scanning/alerts?state=open&ref=refs/heads/master&tool_name=Trivy&per_page=100`).map(parseAlert)
  const kevData = await (await fetch(KEV_URL)).json()
  const kev = new Set(kevData.vulnerabilities.map((v) => v.cveID))
  const exposure = JSON.parse(readFileSync(new URL('../security/exposure.json', import.meta.url), 'utf8'))
  const groups = groupAndSort(alerts, { kev, exposure })

  const seen = new Set(stateFile && existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : [])
  const isNew = (g) => Boolean(stateFile) && g.numbers.some((n) => !seen.has(n))
  if (stateFile) console.log(groups.some(isNew) ? `새 취약점 있음: 라이브러리 ${groups.filter(isNew).length}개` : '새 취약점 없음')
  console.log(`열린 취약점 ${alerts.length}건, 라이브러리 ${groups.length}개 (마지막 검사 ${last.created_at})\n`)
  if (groups.length) {
    console.log('| 순서 | 영역 | 라이브러리 | 최고 등급 | 건수 | 실제 악용 | 외부 노출 | 수정 버전 |')
    console.log('|---|---|---|---|---|---|---|---|')
    groups.forEach((g, n) => console.log(
      `| ${n + 1} | ${g.area} | ${isNew(g) ? '[새로] ' : ''}${g.pkg} ${[...g.installed].join(', ')} | ${g.severity} | ${g.cves.size} | ${g.kev ? '있음' : '없음'} | ${EXPOSURE_LABEL[g.exposure]}${g.reason ? `: ${g.reason}` : ''} | ${g.fixable ? '있음' : '없음'} |`))
  }
  if (stateFile) writeFileSync(stateFile, JSON.stringify(alerts.map((a) => a.number)))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
