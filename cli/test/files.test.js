// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scanDir, DiskFile } from '../src/files.js'
import { computeFingerprint } from '../../frontend/src/utils/contentFingerprintCore.js'

let tmp
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-scan-')) })
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }) })
const w = (rel, text = 'x') => { const p = path.join(tmp, 'root', rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text) }

describe('폴더 스캔 (웹 폴더 공유와 같은 제외 규칙)', () => {
  it('상대 경로·경로 조각·루트 이름을 만든다', async () => {
    w('a.txt'); w('sub/b.txt'); w('sub/deep/c.txt')
    const r = await scanDir(path.join(tmp, 'root'))
    expect(r.root).toBe('root')
    expect(r.entries.map((e) => e.relPath)).toEqual(['a.txt', 'sub/b.txt', 'sub/deep/c.txt'])
    expect(r.entries[2].pathParts).toEqual(['root', 'sub', 'deep'])
    expect(r.totalBytes).toBe(3)
  })

  it('점으로 시작하는 파일·폴더, 임시 파일, 빈 파일, 심볼릭 링크는 뺀다', async () => {
    w('ok.txt'); w('.hidden'); w('.git/config'); w('~$lock.docx'); w('x.tmp'); w('y.part'); w('thumbs.db'); w('empty.txt', '')
    fs.symlinkSync(path.join(tmp, 'root', 'ok.txt'), path.join(tmp, 'root', 'link.txt'))
    w('.abc.clipshare.part', 'partial')
    const r = await scanDir(path.join(tmp, 'root'))
    expect(r.entries.map((e) => e.relPath)).toEqual(['ok.txt'])
    expect(r.excluded).toBeGreaterThanOrEqual(7)
  })

  it('깊이 8 을 넘는 폴더는 제외하고, 파일이 한도를 넘으면 overLimit', async () => {
    w('1/2/3/4/5/6/7/ok.txt'); w('1/2/3/4/5/6/7/8/too-deep.txt')
    let r = await scanDir(path.join(tmp, 'root'))
    expect(r.entries.map((e) => e.relPath)).toEqual(['1/2/3/4/5/6/7/ok.txt'])
    for (let i = 0; i < 5; i++) w(`m/${i}.txt`)
    r = await scanDir(path.join(tmp, 'root'), { maxFiles: 3 })
    expect(r.overLimit).toBe(true)
    expect(r.entries.length).toBe(3)
  })

  it('DiskFile 은 웹 File 처럼 지문을 계산할 수 있고, 읽는 중 바뀐 파일은 오류', async () => {
    w('f.bin', 'hello world')
    const f = await DiskFile.open(path.join(tmp, 'root', 'f.bin'))
    expect(await computeFingerprint(f)).toBe(await computeFingerprint(new Blob(['hello world'])))
    fs.truncateSync(f.path, 3)
    await expect(f.slice(0, 11).arrayBuffer()).rejects.toMatchObject({ code: 'FILE_CHANGED' })
  })
})
