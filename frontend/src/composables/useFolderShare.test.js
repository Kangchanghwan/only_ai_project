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
    unregistered: [],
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
    pick: vi.fn(async () => { if (env.pickMode === 'null') return null; if (env.pickMode === 'throw') throw new Error('x'); return handle }),
    scan: vi.fn(async () => {
      if (env.scanError) { const name = env.scanError; if (env.scanErrorOnce) env.scanError = null; const e = new Error('x'); e.name = name; throw e }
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
    unregister: vi.fn((p) => { env.unregistered.push(p) }),
    canStart: () => null,
    getDailyRemaining: () => null,
    track: vi.fn()
  }
  env.deps = deps
  return env
}

const startShare = async (fs) => {
  expect(await fs.begin()).toBe(true) // 확인 단계 없이 바로 공유가 시작된다
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useFolderShare 시작', () => {
  it('begin → 업로드 호출에 folder(id, path, root)가 포함되고 소켓 등록이 먼저 간다', async () => {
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
    expect(env.deps.track).toHaveBeenCalledWith('folder_share_start', expect.objectContaining({ files: 2, bytes: 30 }))
  })

  it('50개씩 나눠 올린다', async () => {
    const files = Array.from({ length: 120 }, (_, i) => ({ relPath: `f${i}.txt`, parts: ['docs'], size: 1, lastModified: 1 }))
    const env = makeEnv({ files })
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    const sizes = env.deps.upload.mock.calls.map((c) => c[0].length)
    expect(sizes).toEqual([PRESIGN_BATCH, PRESIGN_BATCH, 20])
  })

  it('1,000개 초과 폴더는 시작하지 않고 TOO_MANY, state idle', async () => {
    const env = makeEnv({ overLimit: true })
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('TOO_MANY')
    expect(fs.state.value).toBe('idle')
    expect(env.deps.upload).not.toHaveBeenCalled()
    expect(env.registered).toEqual([])
  })

  it('파일이 0개인 폴더는 시작하지 않고 EMPTY', async () => {
    const env = makeEnv({ files: [] })
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('EMPTY')
    expect(fs.state.value).toBe('idle')
    expect(env.deps.upload).not.toHaveBeenCalled()
  })

  it('공유 중 새 폴더가 1,000개 초과/비어 있으면 이전 공유가 live 로 유지된다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.overLimit = true
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('TOO_MANY')
    expect(fs.state.value).toBe('live')
    env.overLimit = false
    env.files.length = 0
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('EMPTY')
    expect(fs.state.value).toBe('live')
    expect(fs.folderId.value).toBe('AbCdEfGhIj12')
    expect(env.unregistered).toEqual([])
  })

  it('폴더 선택창을 취소하면(null) 상태가 그대로', async () => {
    const env = makeEnv()
    env.deps.pick = vi.fn(async () => null)
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(fs.state.value).toBe('idle')
  })

  it('공유 중 새 폴더를 begin 하면 곧바로 이전 공유가 unregister 로 끝나고 새 공유가 live (파일 삭제 없음)', async () => {
    const env = makeEnv()
    const ids = ['FirstId000001', 'SecondId00002']
    env.deps.genId = () => ids.shift()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(await fs.begin()).toBe(true)
    expect(env.stopWatch).toHaveBeenCalled()
    expect(env.unregistered).toEqual([{ roomId: ROOM, folderId: 'FirstId000001' }])
    expect(env.deps.track).toHaveBeenCalledWith('folder_share_stop', {})
    expect(env.deps.deleteFile).not.toHaveBeenCalled()
    expect(fs.state.value).toBe('live')
    expect(fs.folderId.value).toBe('SecondId00002')
  })

  it('공유 중 폴더 선택창을 취소하거나 실패해도 이전 공유가 live 로 이어진다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.pickMode = 'null'
    expect(await fs.begin()).toBe(false)
    expect(fs.state.value).toBe('live')
    env.pickMode = 'throw'
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('PICK_FAILED')
    expect(fs.state.value).toBe('live')
    expect(env.unregistered).toEqual([])
  })

  it('스캔이 실패하면 이전 공유가 live 로 유지된다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.scanError = 'Error'
    env.scanErrorOnce = true
    expect(await fs.begin()).toBe(false)
    expect(fs.error.value).toBe('SCAN_FAILED')
    expect(fs.state.value).toBe('live')
    expect(env.unregistered).toEqual([])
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
  })

  it('10분마다 서버에 없는 파일을 다시 올린다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.uploaded.length = 0
    env.serverNames.clear() // 1일 수명 만료 등
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(env.uploaded).toHaveLength(1)
    expect(env.deleted).toEqual([])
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

describe('useFolderShare 공유 끝내기·재연결·다시 열기', () => {
  it('일시정지·공유 중지·다시 연결·기록 지우기 함수는 없다', async () => {
    const fs = useFolderShare(makeEnv().deps)
    for (const k of ['pause', 'resume', 'stop', 'reconnectPermission', 'discardForeign']) expect(fs[k]).toBeUndefined()
  })

  it('소켓 재연결하면 folder-register 를 다시 보낸다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    await fs.onReconnected()
    expect(env.registered).toHaveLength(2)
    expect(env.registered[1]).toEqual(env.registered[0])
  })

  it('재연결했는데 같은 네트워크 방이 아니면 공유를 끝낸다(idle, unregister)', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.ipRoom = 'ip-room-2'
    await fs.onReconnected()
    expect(fs.state.value).toBe('idle')
    expect(env.unregistered).toEqual([{ roomId: ROOM, folderId: 'AbCdEfGhIj12' }])
    expect(env.registered).toHaveLength(1)
    expect(env.stopWatch).toHaveBeenCalled()
  })

  it('폴더 접근을 잃으면(NotAllowedError) 공유를 끝낸다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.scanError = 'NotAllowedError'
    await fs.tick()
    expect(fs.state.value).toBe('idle')
    expect(env.unregistered).toEqual([{ roomId: ROOM, folderId: 'AbCdEfGhIj12' }])
    expect(env.deps.track).toHaveBeenCalledWith('folder_share_stop', {})
  })

  it('다시 열면 예전 기록을 지우기만 하고 공유를 재개하지 않는다', async () => {
    const env = makeEnv()
    env.stored = { folderId: 'AbCdEfGhIj12', roomId: ROOM, root: 'docs', entries: {}, handle: env.handle }
    const fs = useFolderShare(env.deps)
    await fs.restore()
    expect(env.deps.idb.clear).toHaveBeenCalled()
    expect(env.stored).toBeNull()
    expect(fs.state.value).toBe('idle')
    expect(env.registered).toHaveLength(0)
    expect(env.deps.watch).not.toHaveBeenCalled()
  })

  it('공유 중에도 IndexedDB 에 기록을 저장하지 않는다', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(env.deps.idb.save).not.toHaveBeenCalled()
  })

  it('다른 탭이 잠금을 빼앗으면 이 탭 공유가 끝난다', async () => {
    let stolen
    const fakeLocks = { request: vi.fn((name, opts, cb) => { const held = cb(); return new Promise((_, rej) => { stolen = rej; held }) }) }
    const orig = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks')
    Object.defineProperty(globalThis.navigator, 'locks', { value: fakeLocks, configurable: true })
    try {
      const env = makeEnv()
      const fs = useFolderShare(env.deps)
      await startShare(fs)
      stolen(new DOMException('stolen', 'AbortError'))
      await vi.advanceTimersByTimeAsync(0)
      expect(fs.state.value).toBe('idle')
      expect(env.unregistered).toHaveLength(1)
    } finally {
      if (orig) Object.defineProperty(globalThis.navigator, 'locks', orig)
      else delete globalThis.navigator.locks
    }
  })
})

describe('useFolderShare 받기 사본 구분 (경로 모양)', () => {
  /** 내용은 file.content 로 정하고, 지문은 그 문자열을 그대로 쓴다 */
  function setup(extra) {
    const env = makeEnv({ features: ['folder-share', 'content-hash'], files: [] })
    const room = [] // { fileName, h, folderId }
    env.list = [{ relPath: 'a.txt', parts: [], content: 'AAA' }]
    env.deps.scan = vi.fn(async () => {
      const entries = env.list.map((f) => ({
        relPath: f.relPath,
        pathParts: f.relPath.split('/').slice(0, -1),
        file: { name: f.relPath.split('/').pop(), size: f.content.length, lastModified: 1, content: f.content }
      }))
      return { entries, excluded: 0, excludedNames: [], overLimit: false, totalBytes: 1 }
    })
    env.deps.contentHash = async (file) => `h:${file.content}`
    env.deps.roomHashes = () => {
      const m = new Map()
      for (const r of room) { const l = m.get(r.h) || []; l.push({ fileName: r.fileName, folderId: r.folderId }); m.set(r.h, l) }
      return m
    }
    const baseUpload = env.deps.upload
    env.deps.upload = vi.fn(async (files, opts) => {
      await baseUpload(files, opts)
      for (const u of env.uploaded.slice(room.length)) room.push({ fileName: u.fileName, h: `h:${u.file.content}`, folderId: u.folder.id })
    })
    return env
  }
  const settle = async () => { for (let i = 0; i < 4; i++) { await vi.advanceTimersByTimeAsync(STABLE_MS + 50) } }

  it('내 폴더 파일과 같은 내용이 <root>/원래경로 모양이면 사본으로 보고 올리지 않는다', async () => {
    const env = setup()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(env.uploaded.length).toBe(1)
    env.list = [
      { relPath: 'a.txt', parts: [], content: 'AAA' },
      { relPath: 'docs/a.txt', content: 'AAA' }
    ]
    await fs.tick(); await settle()
    expect(env.uploaded.length).toBe(1)
    expect(fs.skippedDup.value).toBe(1)
  })

  it('하위 경로도 <root>/하위/b.txt 모양이면 건너뛴다', async () => {
    const env = setup()
    env.list = [{ relPath: '하위/b.txt', content: 'BBB' }]
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    expect(env.uploaded.length).toBe(1)
    env.list = [
      { relPath: '하위/b.txt', content: 'BBB' },
      { relPath: 'docs/하위/b.txt', content: 'BBB' }
    ]
    await fs.tick(); await settle()
    expect(env.uploaded.length).toBe(1)
    expect(fs.skippedDup.value).toBe(1)
  })

  it('받기 모양이 아닌 같은 내용(다른곳/a.txt)은 올린다', async () => {
    const env = setup()
    const fs = useFolderShare(env.deps)
    await startShare(fs)
    env.list = [
      { relPath: 'a.txt', parts: [], content: 'AAA' },
      { relPath: '다른곳/a.txt', content: 'AAA' }
    ]
    await fs.tick(); await settle()
    expect(env.uploaded.length).toBe(2)
    expect(fs.skippedDup.value).toBe(0)
  })
})
