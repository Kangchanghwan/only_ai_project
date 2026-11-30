import { describe, it, expect, vi, afterEach } from 'vitest'
import { scanDirectory, isExcludedName, watchDirectory, isFolderFlagOn, isFolderPickerSupported, FOLDER_MAX_DEPTH } from './folderSource'

export const fileH = (name, size = 5, lastModified = 1) => ({ kind: 'file', name, getFile: async () => ({ name, size, lastModified }) })
export const dirH = (name, children = []) => ({
  kind: 'directory',
  name,
  values: async function* () { for (const c of children) yield c }
})

afterEach(() => vi.useRealTimers())

describe('isExcludedName', () => {
  it.each(['.hidden', '.env', '.env.local', '.DS_Store', '~$doc.docx', 'a.tmp', 'a.PART', 'x.crdownload', 'k.key', 'c.pem', 'Thumbs.db', 'desktop.ini'])('%s 제외', (n) => {
    expect(isExcludedName(n)).toBe(true)
  })
  it.each(['report.pdf', 'keynote.txt', 'env.txt', 'a.tmpl'])('%s 포함', (n) => {
    expect(isExcludedName(n)).toBe(false)
  })
})

describe('scanDirectory', () => {
  it('재귀로 훑고 상대경로·경로 조각을 만든다', async () => {
    const root = dirH('docs', [fileH('a.txt'), dirH('sub', [fileH('b.txt', 7), dirH('deep', [fileH('c.txt')])])])
    const r = await scanDirectory(root)
    expect(r.entries.map((e) => e.relPath).sort()).toEqual(['a.txt', 'sub/b.txt', 'sub/deep/c.txt'])
    const b = r.entries.find((e) => e.relPath === 'sub/b.txt')
    expect(b.pathParts).toEqual(['docs', 'sub'])
    expect(r.totalBytes).toBe(17)
    expect(r.overLimit).toBe(false)
  })

  it('자동 제외: 숨김·임시·0바이트 파일과 숨김 폴더, 개수와 예시 이름', async () => {
    const root = dirH('p', [
      fileH('ok.txt'), fileH('.env'), fileH('~$a.docx'), fileH('x.tmp'), fileH('empty.txt', 0),
      dirH('.git', [fileH('config')])
    ])
    const r = await scanDirectory(root)
    expect(r.entries.map((e) => e.relPath)).toEqual(['ok.txt'])
    expect(r.excluded).toBe(5)
    expect(r.excludedNames.length).toBeLessThanOrEqual(3)
    expect(r.excludedNames).toContain('.env')
  })

  it('경로가 8단계(루트 포함)를 넘는 파일은 제외한다', async () => {
    let leaf = dirH('d9', [fileH('too-deep.txt')])
    for (let i = 8; i >= 2; i--) leaf = dirH('d' + i, [fileH(`f${i}.txt`), leaf])
    const root = dirH('d1', [leaf])
    const r = await scanDirectory(root)
    const depths = r.entries.map((e) => e.pathParts.length)
    expect(Math.max(...depths)).toBe(FOLDER_MAX_DEPTH)
    expect(r.entries.some((e) => e.relPath.endsWith('too-deep.txt'))).toBe(false)
    expect(r.excluded).toBeGreaterThan(0)
  })

  it('파일이 한도를 넘으면 overLimit 으로 멈춘다', async () => {
    const root = dirH('big', Array.from({ length: 12 }, (_, i) => fileH(`f${i}.txt`)))
    const r = await scanDirectory(root, { maxFiles: 10 })
    expect(r.overLimit).toBe(true)
    expect(r.entries).toHaveLength(10)
  })

  it('읽는 중 사라진 파일은 건너뛴다', async () => {
    const gone = { kind: 'file', name: 'gone.txt', getFile: async () => { throw new Error('NotFound') } }
    const r = await scanDirectory(dirH('p', [gone, fileH('a.txt')]))
    expect(r.entries).toHaveLength(1)
  })
})

describe('watchDirectory', () => {
  it('FileSystemObserver 가 없으면 3초마다 알린다', () => {
    vi.useFakeTimers()
    const cb = vi.fn()
    const stop = watchDirectory({}, cb, { win: {} })
    vi.advanceTimersByTime(3000)
    expect(cb).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(6000)
    expect(cb).toHaveBeenCalledTimes(3)
    stop()
    vi.advanceTimersByTime(9000)
    expect(cb).toHaveBeenCalledTimes(3)
  })

  it('FileSystemObserver 이벤트는 500ms 디바운스', () => {
    vi.useFakeTimers()
    let fire
    class Obs { constructor(f) { fire = f } observe() { return Promise.resolve() } disconnect() {} }
    const cb = vi.fn()
    watchDirectory({}, cb, { win: { FileSystemObserver: Obs } })
    fire([]); fire([]); fire([])
    vi.advanceTimersByTime(499)
    expect(cb).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('observe 가 실패하면 폴링으로 바꾼다', async () => {
    vi.useFakeTimers()
    class Obs { constructor() {} observe() { return Promise.reject(new Error('x')) } disconnect() {} }
    const cb = vi.fn()
    watchDirectory({}, cb, { win: { FileSystemObserver: Obs } })
    await Promise.resolve(); await Promise.resolve()
    vi.advanceTimersByTime(3000)
    expect(cb).toHaveBeenCalledTimes(1)
  })
})

describe('플래그와 지원 여부', () => {
  const mk = (search, stored) => {
    const store = { ...(stored ? { cs_folder: stored } : {}) }
    return { location: { search }, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } }, store }
  }
  it('아무것도 없으면 꺼짐', () => expect(isFolderFlagOn(mk('', null))).toBe(false))
  it('localStorage cs_folder=1 이면 켜짐', () => expect(isFolderFlagOn(mk('', '1'))).toBe(true))
  it('?folder=1 이면 켜지고 localStorage 에 저장', () => {
    const w = mk('?folder=1', null)
    expect(isFolderFlagOn(w)).toBe(true)
    expect(w.store.cs_folder).toBe('1')
  })
  it('showDirectoryPicker 가 있어야 지원', () => {
    expect(isFolderPickerSupported({})).toBe(false)
    expect(isFolderPickerSupported({ showDirectoryPicker() {} })).toBe(true)
  })
})
