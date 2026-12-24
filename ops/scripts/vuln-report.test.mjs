// node --test ops/scripts/vuln-report.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { groupAndSort, parseAlert } from './vuln-report.mjs'

const alert = (number, area, pkg, cve, severity) => ({
  number, rule: { id: cve },
  most_recent_instance: { category: area, message: { text: `Package: ${pkg}\nInstalled Version: 1.0.0\nVulnerability ${cve}\nSeverity: ${severity}\nFixed Version: 1.0.1\nLink: [x](y)` } },
})
const exposure = { backend: { multer: { exposure: 'public' }, 'fast-xml-parser': { exposure: 'internal' }, 'proxy-addr': { exposure: 'none' } } }

test('악용 중 > 외부 노출 > 등급 순으로 라이브러리별로 묶는다', () => {
  const alerts = [
    alert(1, 'backend', 'proxy-addr', 'CVE-1', 'CRITICAL'),
    alert(2, 'backend', 'fast-xml-parser', 'CVE-2', 'CRITICAL'),
    alert(3, 'backend', 'multer', 'CVE-3', 'HIGH'),
    alert(4, 'backend', 'multer', 'CVE-4', 'LOW'),
    alert(5, 'backend', 'new-lib', 'CVE-5', 'CRITICAL'),
    alert(6, 'frontend', 'old-lib', 'CVE-6', 'LOW'),
  ].map(parseAlert)
  const got = groupAndSort(alerts, { kev: new Set(['CVE-6']), exposure })
  assert.deepEqual(got.map((g) => g.pkg), ['old-lib', 'multer', 'new-lib', 'fast-xml-parser', 'proxy-addr'])
  assert.equal(got[1].severity, 'HIGH')
  assert.equal(got[1].cves.size, 2)
})
