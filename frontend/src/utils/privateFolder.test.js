import { describe, it, expect } from 'vitest'
import { deriveLockFromMaster, encryptFolderMeta, decryptFolderMeta, randomBytes, b64u } from './lockCrypto'
import { makeFolderEp, makeFolderEr, resolveFolder, resolveFileFolders, hasEncFolder, resolveFolderMessage } from './privateFolder'
import { groupFolderItems } from './groupFolderItems'

const keyOf = async () => (await deriveLockFromMaster(randomBytes(32), b64u(randomBytes(16)))).encKey

describe('encryptFolderMeta / decryptFolderMeta', () => {
  it('왕복하고, 다른 열쇠나 깨진 문자열은 null', async () => {
    const k1 = await keyOf()
    const k2 = await keyOf()
    const s = await encryptFolderMeta(k1, { p: ['비밀폴더', '하위'], r: '비밀폴더' })
    expect(s).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(s).not.toContain('비밀폴더')
    expect(await decryptFolderMeta(k1, s)).toEqual({ p: ['비밀폴더', '하위'], r: '비밀폴더' })
    expect(await decryptFolderMeta(k2, s)).toBeNull()
    expect(await decryptFolderMeta(k1, 'abc')).toBeNull()
    expect(await decryptFolderMeta(k1, null)).toBeNull()
  })

  it('같은 내용도 매번 다른 암호문', async () => {
    const k = await keyOf()
    expect(await encryptFolderMeta(k, { r: 'x' })).not.toBe(await encryptFolderMeta(k, { r: 'x' }))
  })

  it('서버 상한(2048자)을 넘는 경로는 ep 를 만들지 않는다', async () => {
    const k = await keyOf()
    const long = Array.from({ length: 8 }, () => '가'.repeat(100))
    expect(await makeFolderEp(k, long, 'r')).toBeNull()
    expect(await makeFolderEr(k, 'docs')).toMatch(/\./)
  })
})

describe('받는 쪽 복호화', () => {
  const mkFile = (name, folder) => ({ name, roomId: 'prv-g-aaaa', locked: true, size: 1, created: '2026-11-30T00:00:00Z', ...(folder ? { folder } : {}) })

  it('ep 를 풀어 평문 folder 로 바꾸고 테두리 묶음이 된다', async () => {
    const k = await keyOf()
    const ep1 = await makeFolderEp(k, ['docs'], 'docs')
    const ep2 = await makeFolderEp(k, ['docs', 'sub'], 'docs')
    const files = await resolveFileFolders([
      mkFile('a', { id: 'folder-1', ep: ep1, status: 'live' }),
      mkFile('b', { id: 'folder-1', ep: ep2, status: 'live' }),
      mkFile('c')
    ], () => k)
    expect(files[0].folder).toEqual({ id: 'folder-1', path: ['docs'], root: 'docs', status: 'live' })
    expect(files[1].folder.path).toEqual(['docs', 'sub'])
    expect(files[2].folder).toBeUndefined()
    const items = files.map((f, i) => ({ kind: 'file', key: f.name, ts: 10 - i, file: f }))
    const grouped = groupFolderItems(items)
    expect(grouped.filter((g) => g.kind === 'folder-frame')).toHaveLength(2)
    expect(JSON.stringify(files)).not.toContain('"ep"')
  })

  it('못 풀면(다른 열쇠·열쇠 없음) folder 를 떼어 낱개 파일로 둔다', async () => {
    const k = await keyOf()
    const other = await keyOf()
    const ep = await makeFolderEp(k, ['docs'], 'docs')
    const f = mkFile('a', { id: 'folder-1', ep, status: 'live' })
    expect((await resolveFileFolders([f], () => other))[0].folder).toBeUndefined()
    expect((await resolveFileFolders([f], () => null))[0].folder).toBeUndefined()
    expect(await resolveFolder(k, { id: 'folder-1', ep: 'bad.bad', status: 'live' })).toBeUndefined()
  })

  it('평문 folder 나 folder 없는 목록은 그대로(같은 배열)', async () => {
    const list = [mkFile('a', { id: 'folder-1', path: ['x'], root: 'x', status: 'live' }), mkFile('b')]
    expect(await resolveFileFolders(list, () => null)).toBe(list)
  })

  it('소켓 메시지(배치)의 folder.ep 를 풀어 준다', async () => {
    const k = await keyOf()
    const ep = await makeFolderEp(k, ['docs', 'sub'], 'docs')
    const msg = { type: 'file-uploaded', roomId: 'prv-g-aaaa', files: [
      { fileName: 'a', locked: true, size: 1, created: 'x', folder: { id: 'folder-1', ep, status: 'live' } },
      { fileName: 'b', locked: true, size: 1, created: 'x', folder: { id: 'folder-1', ep: 'zz.zz', status: 'live' } }
    ] }
    expect(hasEncFolder(msg)).toBe(true)
    const out = await resolveFolderMessage(msg, () => k)
    expect(out.files[0].folder).toEqual({ id: 'folder-1', path: ['docs', 'sub'], root: 'docs', status: 'live' })
    expect(out.files[1].folder).toBeUndefined()
    expect(hasEncFolder(out)).toBe(false)
  })
})
