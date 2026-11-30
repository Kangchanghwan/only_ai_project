import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useFolderShare, PRESIGN_BATCH, STABLE_MS } from './useFolderShare'

const ROOM = 'ip-room-1'

function makeWin({ picker = true } = {}) {
  return {
    location: { search: '' },
    ...(picker ? { showDirectoryPicker() {} } : {})
  }
}

/** 가짜 폴더: files 를 바꾸면 다음 scan 결과가 바뀐다 */
function makeEnv(over = {}) {
  const env = {
    files: [{ relPath: 'a.txt', parts: ['docs'], size: 10, lastModified: 1 }],
    scope: 'ip',
    ipRoom: ROOM,
    stored: null,
    watchCb: null,
    stopWatch: vi.fn(),
    uploaded: [],
    deleted: [],
    registered: [],
    serverNames: new Set(),
    counter: 0,
    overLimit: false,
    ...over
  }
  const handle = { name: 'docs', queryPermission: vi.fn(async () => 'granted'), requestPermission: vi.fn(async () => 'granted') }
  env.handle = handle
  const toEntries = () => env.files.map((f) => ({ relPath: f.relPath, pathParts: f.parts, file: { name: f.relPath.split('/').pop(), size: f.size, lastModified: f.lastModified } }))
  const deps = {
    win: makeWin(over.win),
    fetchFeatures: vi.fn(async () => (over.features ?? ['folder-share'])),
    idb: {
      load: vi.fn(async () => env.stored),
      save: vi.fn(async (rec) => { env.stored = rec; return true }),
      clear: vi.fn(async () => { env.stored = null; return true })
    },
    getScope: () => env.scope,
    getIpRoomId: () => env.ipRoom,
    pick: vi.fn(async () => handle),
    scan: vi.fn(async () => {
      const entries = toEntries()
      return { entries, excluded: 2, excludedNames: ['.env', '~$a'], overLimit: env.overLimit, totalBytes: entries.reduce((s, e) => s + e.file.size, 0) }
    }),
    watch: vi.fn((h, cb) => { env.watchCb = cb; return env.stopWatch }),
    genId: () => 'AbCdEfGhIj12',
    upload: vi.fn(async (files, opts) => {
      for (const file of files) {
        const fileName = `stored-${++env.counter}`
        const folder = opts.folder(file)
        env.uploaded.push({ file, roomId: opts.roomId, folder, fileName })
        env.serverNames.add(fileName)
        opts.onResult(file, { fileName })
      }
    }),
    deleteFile: vi.fn(async (roomId, name) => { env.deleted.push(name); env.serverNames.delete(name) }),
    listServerNames: vi.fn(async () => new Set(env.serverNames)),
    register: vi.fn(async (p) => { env.registered.push(p) }),
    canStart: () => null,
    getDailyRemaining: () => null,
    track: vi.fn()
  }
  env.deps = deps
  return env
}

const startShare = async (fs) => {
  expect(await fs.begin()).toBe(true)
  expect(await fs.confirm()).toBe(true)
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useFolderShare 시작', () => {
  it('begin → pending 에 요약(개수·용량·자동 제외·최근 파일)이 만들어진다', async () => {
    const env = makeEnv({ files: [
      { relPath: 'a.txt', parts: ['docs'], size: 10, lastModified: 1 },
      { relPath: 'b.txt', parts: ['docs'], size: 20, lastModified: 4 },
      { relPath: 'c.txt', parts: ['docs'], size: 30, lastModified: 3 },
      { relPath: 'd.txt', parts: ['docs'], size: 40, lastModified: 2 }
    ] })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(fs.state.value).toBe('pending')
    expect(fs.pending.value).toMatchObject({ name: 'docs', count: 4, bytes: 100, excluded: 2, overLimit: false })
    expect(fs.pending.value.recent.map((r) => r.name)).toEqual(['b.txt', 'c.txt', 'd.txt'])
  })

  it('confirm → 업로드 호출에 folder(id, path, root)가 포함되고 소켓 등록이 먼저 간다', async () => {
    const env = makeEnv({ files: [
      { relPath: 'a.txt', parts: ['docs'], size: 10, lastModified: 1 },
      { relPath: 'sub/b.txt', parts: ['docs', 'sub'], size: 20, lastModified: 2 }
    ] })
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(env.registered).toEqual([{ roomId: ROOM, folderId: 'AbCdEfGhIj12', root: 'docs' }])
    expect(env.uploaded).toHaveLength(2)
    expect(env.uploaded.map((u) => u.folder)).toEqual([
      { id: 'AbCdEfGhIj12', path: ['docs'], root: 'docs' },
      { id: 'AbCdEfGhIj12', path: ['docs', 'sub'], root: 'docs' }
    ])
    expect(env.uploaded.every((u) => u.roomId === ROOM)).toBe(true)
    expect(fs.state.value).toBe('live')
    expect(fs.count.value).toBe(2)
    expect(env.stored.entries['sub/b.txt'].fileName).toBe('stored-2')
    expect(env.deps.track).toHaveBeenCalledWith('folder_share_start', { files: 2, bytes: 30 })
  })

  it('50개씩 나눠 올린다', async () => {
    const files = Array.from({ length: 120 }, (_, i) => ({ relPath: `f${i}.txt`, parts: ['docs'], size: 1, lastModified: 1 }))
    const env = makeEnv({ files })
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    const sizes = env.deps.upload.mock.calls.map((c) => c[0].length)
    expect(sizes).toEqual([PRESIGN_BATCH, PRESIGN_BATCH, 20])
  })

  it('1,000개 초과 폴더는 시작할 수 없다', async () => {
    const env = makeEnv({ overLimit: true })
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(fs.pending.value.overLimit).toBe(true)
    expect(fs.error.value).toBe('TOO_MANY')
    expect(await fs.confirm()).toBe(false)
    expect(env.deps.upload).not.toHaveBeenCalled()
    fs.cancel()
    expect(fs.state.value).toBe('idle')
  })

  it('취소하면 아무것도 올리지 않는다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await fs.begin()
    fs.cancel()
    expect(fs.state.value).toBe('idle')
    expect(env.deps.upload).not.toHaveBeenCalled()
    expect(env.registered).toEqual([])
  })

  it('남은 하루 한도를 넘으면 경고 표시', async () => {
    const env = makeEnv()
    env.deps.getDailyRemaining = () => 5
    const fs = useFolderShare(env.deps)
    await fs.begin()
    expect(fs.pending.value.quotaExceeded).toBe(true)
  })

  it('폴더 선택창을 취소하면(null) 상태가 그대로', async () => {
    const env = makeEnv()
    env.deps.pick = vi.fn(async () => null)
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(fs.state.value).toBe('idle')
  })

  it('이미 공유 중이면 두 번째는 시작하지 않는다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('ALREADY')
  })
})

describe('useFolderShare 조건', () => {
  it('백엔드가 folder-share 를 모르면 메뉴가 없고 시작도 안 된다', async () => {
    const env = makeEnv({ features: [] })
    const fs = useFolderShare(env.deps)
    await fs.ready
    expect(fs.enabled.value).toBe(false)
    expect(fs.scopeAvailability('ip')).toBe('off')
    expect(await fs.begin()).toBe(false)
  })

  it('/health 호출이 실패해도 메뉴가 없다', async () => {
    const env = makeEnv()
    env.deps.fetchFeatures = vi.fn(async () => { throw new Error('x') })
    const fs = useFolderShare(env.deps)
    await fs.ready
    expect(fs.enabled.value).toBe(false)
  })

  it('지원 브라우저 + 백엔드 지원이면 켜진다', async () => {
    const fs = useFolderShare(makeEnv().deps)
    await fs.ready
    expect(fs.enabled.value).toBe(true)
  })

  it('폴더 선택 API가 없는 브라우저(Safari 등)는 꺼져 있다', async () => {
    const fs = useFolderShare(makeEnv({ win: { picker: false } }).deps)
    await fs.ready
    expect(fs.enabled.value).toBe(false)
    expect(fs.scopeAvailability('ip')).toBe('off')
  })

  it('범위별: ip 는 사용 가능, global/prv 는 이유와 함께 막힘', async () => {
    const fs = useFolderShare(makeEnv().deps)
    await fs.ready
    expect(fs.scopeAvailability('ip')).toBe('ok')
    expect(fs.scopeAvailability('global')).toBe('global')
    expect(fs.scopeAvailability('prv:room-1')).toBe('private')
  })

  it('ip 탭이 아니면 begin 이 아무것도 하지 않는다', async () => {
    const env = makeEnv({ scope: 'global' })
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(env.deps.pick).not.toHaveBeenCalled()
  })

  it('잠금이 켜져 있으면 시작하지 않고 이유를 남긴다', async () => {
    const env = makeEnv()
    env.deps.canStart = () => 'LOCK_ON'
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('LOCK_ON')
  })
})

describe('useFolderShare 변경 반영', () => {
  it('바뀐 파일은 안정된 뒤 다시 올리고 이전 파일을 지운다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.uploaded.length = 0
    env.files[0] = { ...env.files[0], size: 99, lastModified: 5 }

    await env.watchCb() // 첫 스캔: 아직 쓰는 중일 수 있어 올리지 않는다
    expect(env.uploaded).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(STABLE_MS) // 크기가 그대로면 올린다
    expect(env.uploaded).toHaveLength(1)
    expect(env.uploaded[0].file.size).toBe(99)
    expect(env.deleted).toEqual(['stored-1'])
    expect(env.stored.entries['a.txt']).toMatchObject({ size: 99, fileName: 'stored-2' })
  })

  it('쓰는 중이라 크기가 계속 바뀌면 올리지 않는다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.uploaded.length = 0
    env.files[0] = { ...env.files[0], size: 50, lastModified: 5 }
    await env.watchCb()
    env.files[0] = { ...env.files[0], size: 80, lastModified: 6 }
    await vi.advanceTimersByTimeAsync(STABLE_MS)
    expect(env.uploaded).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(STABLE_MS)
    expect(env.uploaded).toHaveLength(1)
  })

  it('새 파일은 올리고, 하위 폴더 경로가 folder.path 에 들어간다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.uploaded.length = 0
    env.files.push({ relPath: 'sub/new.txt', parts: ['docs', 'sub'], size: 3, lastModified: 9 })
    await env.watchCb()
    await vi.advanceTimersByTimeAsync(STABLE_MS)
    expect(env.uploaded).toHaveLength(1)
    expect(env.uploaded[0].folder.path).toEqual(['docs', 'sub'])
  })

  it('사라진 파일은 즉시 삭제 호출', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.files.length = 0
    await env.watchCb()
    expect(env.deps.deleteFile).toHaveBeenCalledWith(ROOM, 'stored-1')
    expect(fs.count.value).toBe(0)
    expect(env.stored.entries).toEqual({})
  })

  it('일시정지 중에는 변경을 무시하고, 다시 시작하면 반영한다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    fs.pause()
    expect(fs.state.value).toBe('paused')
    expect(env.stopWatch).toHaveBeenCalled()
    env.files.length = 0
    await fs.tick()
    expect(env.deps.deleteFile).not.toHaveBeenCalled()
    await fs.resume()
    expect(fs.state.value).toBe('live')
    expect(env.deps.deleteFile).toHaveBeenCalledWith(ROOM, 'stored-1')
  })

  it('10분마다 서버에 없는 파일을 다시 올린다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.uploaded.length = 0
    env.serverNames.clear() // 1일 수명 만료 등
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(env.uploaded).toHaveLength(1)
    expect(env.stored.entries['a.txt'].fileName).toBe('stored-2')
  })

  it('한도를 넘는 폴더를 일부만 읽은 스캔에서는 지우지 않는다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.files.length = 0
    env.overLimit = true
    await env.watchCb()
    expect(env.deps.deleteFile).not.toHaveBeenCalled()
  })
})

describe('useFolderShare 중지·재연결·다시 열기', () => {
  it('공유 중지: 올린 파일 전부 삭제 + 매니페스트 삭제', async () => {
    const env = makeEnv({ files: [
      { relPath: 'a.txt', parts: ['docs'], size: 1, lastModified: 1 },
      { relPath: 'b.txt', parts: ['docs'], size: 1, lastModified: 1 }
    ] })
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    await fs.stop()
    expect(env.deleted.sort()).toEqual(['stored-1', 'stored-2'])
    expect(env.stored).toBeNull()
    expect(fs.state.value).toBe('idle')
    expect(env.deps.track).toHaveBeenCalledWith('folder_share_stop', { files: 2 })
  })

  it('소켓 재연결하면 folder-register 를 다시 보낸다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    await fs.onReconnected()
    expect(env.registered).toHaveLength(2)
    expect(env.registered[1]).toEqual(env.registered[0])
  })

  it('재연결했는데 같은 네트워크 방이 아니면 멈추고 foreign 으로', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.ipRoom = 'ip-room-2'
    await fs.onReconnected()
    expect(fs.state.value).toBe('foreign')
    expect(env.registered).toHaveLength(1)
  })

  it('다시 열면 권한이 granted 일 때 자동 재개한다', async () => {
    const env = makeEnv()
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: { 'a.txt': { size: 10, lastModified: 1, fileName: 'stored-1' } }, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(fs.state.value).toBe('live')
    expect(env.registered).toEqual([{ roomId: ROOM, folderId: 'AbCdEfGhIj12', root: 'docs' }])
    expect(env.deps.watch).toHaveBeenCalled()
    expect(env.deps.upload).not.toHaveBeenCalled() // 안 바뀐 파일은 다시 올리지 않는다
  })

  it('권한이 없으면 needsPermission, "다시 연결"이 성공하면 재개', async () => {
    const env = makeEnv()
    env.handle.queryPermission = vi.fn(async () => 'prompt')
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: {}, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(fs.state.value).toBe('needsPermission')
    expect(env.registered).toHaveLength(0)
    expect(await fs.reconnectPermission()).toBe(true)
    expect(env.handle.requestPermission).toHaveBeenCalledWith({ mode: 'read' })
    expect(fs.state.value).toBe('live')
  })

  it('다시 연결을 거절하면 상태가 그대로', async () => {
    const env = makeEnv()
    env.handle.queryPermission = vi.fn(async () => 'prompt')
    env.handle.requestPermission = vi.fn(async () => 'denied')
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: {}, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(await fs.reconnectPermission()).toBe(false)
    expect(fs.state.value).toBe('needsPermission')
  })

  it('다른 네트워크 방이면 재개하지 않고 foreign, 폐기하면 기록 삭제', async () => {
    const env = makeEnv({ ipRoom: 'ip-room-OTHER' })
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: {}, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(fs.state.value).toBe('foreign')
    expect(env.registered).toHaveLength(0)
    expect(env.deps.watch).not.toHaveBeenCalled()
    await fs.discardForeign()
    expect(fs.state.value).toBe('idle')
    expect(env.stored).toBeNull()
  })

  it('백엔드가 폴더 공유를 모르면 저장된 공유도 이어 가지 않는다', async () => {
    const env = makeEnv({ features: [] })
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: {}, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(fs.state.value).toBe('idle')
  })
})
