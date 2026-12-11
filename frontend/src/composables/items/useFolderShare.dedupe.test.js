import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { File as NodeFile } from 'node:buffer'
import { useFolderShare } from './useFolderShare'
import { useReceiveFolder } from './useReceiveFolder'
import { computeFingerprint } from '../../utils/contentFingerprintCore'

const ROOM = 'ip-room-1'
const realTimeout = globalThis.setTimeout
const realWait = (ms) => new Promise((r) => realTimeout(r, ms))
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }

/** 가짜 폴더 공유 환경. contentOf(relPath) 로 내용을 정하고 roomFiles 가 방 목록이다 */
function makeShare({ features = ['folder-share', 'content-hash'], files, roomFiles = [] } = {}) {
  const env = { files, roomFiles, uploaded: [], counter: 0 }
  const toEntries = () => env.files.map((f) => ({
    relPath: f.relPath, pathParts: f.parts || [],
    file: Object.assign(new NodeFile([f.content], f.relPath.split('/').pop()), { lastModifiedOverride: 1 }),
    _f: f
  })).map((e) => { Object.defineProperty(e.file, 'lastModified', { value: e._f.lastModified ?? 1 }); return { relPath: e.relPath, pathParts: e.pathParts, file: e.file } })
  const handle = { name: 'docs' }
  const deps = {
    win: { location: { search: '' }, showDirectoryPicker() {} },
    fetchFeatures: async () => features,
    idb: { clear: async () => true },
    getScope: () => 'ip',
    getIpRoomId: () => ROOM,
    pick: async () => handle,
    scan: async () => { const entries = toEntries(); return { entries, excluded: 0, excludedNames: [], overLimit: false, totalBytes: 1 } },
    watch: (h, cb) => { env.watchCb = cb; return () => {} },
    genId: () => 'MyFolderId01',
    upload: vi.fn(async (list, opts) => {
      for (const file of list) {
        const fileName = `stored-${++env.counter}`
        const folder = opts.folder(file)
        const h = await deps.contentHash(file, {})
        env.uploaded.push({ fileName, folderId: folder.id })
        env.roomFiles.push({ fileName, h, folderId: folder.id })
        opts.onResult(file, { fileName })
      }
    }),
    deleteFile: vi.fn(async () => {}),
    listServerNames: async () => new Set(env.roomFiles.map((r) => r.fileName)),
    register: vi.fn(async () => {}),
    unregister: vi.fn(),
    canStart: () => null,
    getDailyRemaining: () => null,
    track: vi.fn(),
    contentHash: async (file) => computeFingerprint(file),
    roomHashes: () => {
      const m = new Map()
      for (const r of env.roomFiles) { const l = m.get(r.h) || []; l.push({ fileName: r.fileName, folderId: r.folderId }); m.set(r.h, l) }
      return m
    }
  }
  env.deps = deps
  return env
}

const hashOfText = (t) => computeFingerprint(new NodeFile([t], 'a'))

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('폴더 공유 내용 지문 거르기', () => {
  it('방에 다른 출처의 같은 h 가 있으면 업로드 0회, skippedDup 1', async () => {
    const env = makeShare({ files: [{ relPath: 'a.txt', content: 'hello' }], roomFiles: [{ fileName: 'x', h: await hashOfText('hello'), folderId: 'OtherFolder' }] })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(env.deps.upload).not.toHaveBeenCalled()
    expect(fs.skippedDup.value).toBe(1)
    expect(fs.count.value).toBe(0)
  })

  it('폴더 없이 올라온 일반 파일(folderId null)도 다른 출처로 본다', async () => {
    const env = makeShare({ files: [{ relPath: 'a.txt', content: 'hello' }], roomFiles: [{ fileName: 'x', h: await hashOfText('hello'), folderId: null }] })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(env.uploaded.length).toBe(0)
  })

  it('같은 폴더 안 다른 경로의 같은 내용은 둘 다 올린다', async () => {
    const env = makeShare({ files: [{ relPath: 'a.txt', content: 'same' }, { relPath: 'sub/b.txt', parts: ['sub'], content: 'same' }] })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(env.uploaded.length).toBe(2)
    expect(fs.skippedDup.value).toBe(0)
  })

  it("백엔드에 'content-hash' 기능이 없으면 거르지 않는다", async () => {
    const env = makeShare({ features: ['folder-share'], files: [{ relPath: 'a.txt', content: 'hello' }], roomFiles: [{ fileName: 'x', h: await hashOfText('hello'), folderId: 'Other' }] })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(env.uploaded.length).toBe(1)
  })

  it('건너뛴 파일은 다시 계산하지 않고, 바뀌면 다시 판단한다', async () => {
    const env = makeShare({ files: [{ relPath: 'a.txt', content: 'hello' }], roomFiles: [{ fileName: 'x', h: await hashOfText('hello'), folderId: 'Other' }] })
    const hashSpy = vi.spyOn(env.deps, 'contentHash')
    const fs = useFolderShare(env.deps)
    await fs.begin()
    const calls = hashSpy.mock.calls.length
    await fs.tick(); await fs.tick()
    expect(hashSpy.mock.calls.length).toBe(calls)
    expect(env.uploaded.length).toBe(0)
    // 내용이 바뀜(방에 없는 내용) → 안정화 뒤 올라간다
    env.files[0] = { relPath: 'a.txt', content: 'changed!', lastModified: 2 }
    await fs.tick()
    for (let i = 0; i < 40 && env.uploaded.length === 0; i++) { await vi.advanceTimersByTimeAsync(1100); await realWait(10) }
    expect(env.uploaded.length).toBe(1)
    expect(fs.skippedDup.value).toBe(0)
  })
})

describe('받기 + 공유 루프', () => {
  /** 가짜 디렉터리: 같은 객체를 공유(스캔)하고 받기(쓰기)가 함께 쓴다 */
  function makeDir() {
    const files = new Map() // name → NodeFile
    const dir = {
      files,
      async getDirectoryHandle() { return dir },
      async removeEntry(name) { files.delete(name) },
      async getFileHandle(name, opts) {
        if (!files.has(name)) {
          if (!opts?.create) { const e = new Error('nf'); e.name = 'NotFoundError'; throw e }
          files.set(name, new NodeFile([''], name))
        }
        return {
          async getFile() { return files.get(name) },
          async createWritable() {
            const parts = []
            return { async write(b) { parts.push(b) }, async close() { files.set(name, new NodeFile(parts, name)) }, async abort() {} }
          }
        }
      }
    }
    return dir
  }

  it('같은 폴더를 공유하면서 받아도 추가 업로드가 없다', async () => {
    const dir = makeDir()
    dir.files.set('a.txt', new NodeFile(['hello'], 'a.txt'))
    const env = makeShare({ files: [] })
    env.deps.scan = async () => ({
      entries: [...dir.files.entries()].map(([name, f]) => ({ relPath: name, pathParts: [], file: Object.assign(f, {}) })),
      excluded: 0, excludedNames: [], overLimit: false, totalBytes: 1
    })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(env.uploaded.length).toBe(1)

    // 받기: 방 목록(= 내 업로드 포함)을 같은 폴더에 저장
    const roomList = env.roomFiles.map((r) => ({ name: 'a.txt', url: `u/${r.fileName}`, size: 5, created: 'c', roomId: ROOM }))
    const rf = useReceiveFolder({
      win: { showDirectoryPicker() {} },
      isMobile: false,
      getScope: () => 'ip',
      getRoomId: () => ROOM,
      getFiles: () => roomList,
      pick: async () => dir,
      fetchToWriter: async (u, write) => { await write(new TextEncoder().encode('hello')) },
      track: () => {}
    })
    await rf.start()
    for (let i = 0; i < 20; i++) { await vi.advanceTimersByTimeAsync(10); await realWait(5) }
    await fs.tick(); await fs.tick()
    for (let i = 0; i < 5; i++) { await vi.advanceTimersByTimeAsync(1100); await realWait(5) }
    expect(dir.files.size).toBe(1) // "(1)" 복사본을 만들지 않는다
    expect(env.uploaded.length).toBe(1)
  })

  it('두 기기가 서로 공유+받기: 받은 파일은 올리지 않는다', async () => {
    // 기기 B: 폴더에 받은 파일이 들어오고, 방에는 기기 A 의 같은 내용이 있다
    const hA = await hashOfText('hello')
    const env = makeShare({ files: [], roomFiles: [{ fileName: 'fromA', h: hA, folderId: 'FolderA' }] })
    const fs = useFolderShare(env.deps)
    env.files = [{ relPath: 'a.txt', content: 'hello' }] // 받기가 B 폴더에 써 둔 파일
    await fs.begin()
    await fs.tick()
    expect(env.uploaded.length).toBe(0)
    expect(fs.skippedDup.value).toBe(1)
  })
})
