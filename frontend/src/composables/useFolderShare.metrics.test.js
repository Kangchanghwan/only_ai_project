import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useFolderShare, STABLE_MS } from './useFolderShare'

const ROOM = 'ip-room-1'
const MIN = 60000
const SECRET = 'secret-folder-name'

function makeEnv(over = {}) {
  const env = {
    files: [{ relPath: 'a.txt', parts: [SECRET], size: 10, lastModified: 1 }],
    scope: 'ip', ipRoom: ROOM, clock: 1000, joined: true,
    pickMode: 'ok', scanError: null, overLimit: false, failUpload: false, uploadThrows: false, counter: 0,
    watchCb: null, serverNames: new Set(), unregistered: [], listeners: {},
    ...over
  }
  const handle = { name: SECRET }
  const win = {
    showDirectoryPicker() {},
    addEventListener: vi.fn((e, f) => { env.listeners[e] = f }),
    removeEventListener: vi.fn((e) => { delete env.listeners[e] })
  }
  const toEntries = () => env.files.map((f) => ({ relPath: f.relPath, pathParts: f.parts, file: { name: f.relPath.split('/').pop(), size: f.size, lastModified: f.lastModified } }))
  env.deps = {
    win,
    now: () => env.clock,
    fetchFeatures: async () => ['folder-share', 'folder-share-private'],
    idb: { clear: async () => true },
    getScope: () => env.scope,
    getIpRoomId: () => env.ipRoom,
    getRoomId: () => env.ipRoom,
    isJoined: () => env.joined,
    pick: async () => { if (env.pickMode === 'null') return null; if (env.pickMode === 'throw') throw new Error(SECRET); return handle },
    scan: async () => {
      if (env.scanError) { const e = new Error(SECRET); e.name = env.scanError; throw e }
      const entries = toEntries()
      return { entries, excluded: 0, excludedNames: [], overLimit: env.overLimit, totalBytes: entries.reduce((s, e) => s + e.file.size, 0) }
    },
    watch: (h, cb) => { env.watchCb = cb; return () => {} },
    genId: () => 'AbCdEfGhIj12',
    upload: async (files, opts) => {
      if (env.uploadThrows) throw new Error(SECRET)
      for (const file of files) {
        if (env.failUpload === true || (Array.isArray(env.failUpload) && env.failUpload.includes(file.name))) continue
        const fileName = `stored-${++env.counter}`
        env.serverNames.add(fileName)
        opts.onResult(file, { fileName })
      }
    },
    deleteFile: async () => {},
    listServerNames: async () => new Set(env.serverNames),
    register: async () => {},
    unregister: (p) => { env.unregistered.push(p) },
    canStart: () => null,
    getDailyRemaining: () => null,
    track: vi.fn()
  }
  return env
}
const calls = (env, name) => env.deps.track.mock.calls.filter((c) => c[0] === name).map((c) => c[1])
const names = (env) => env.deps.track.mock.calls.map((c) => c[0])

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('폴더 공유 측정: 시작', () => {
  it('click, pick, scan, start 가 순서대로 가고 값은 범주만 담는다', async () => {
    const env = makeEnv({ files: [
      { relPath: 'a.txt', parts: [SECRET], size: 6 * 1024 * 1024, lastModified: 1 },
      { relPath: 'b.txt', parts: [SECRET], size: 6 * 1024 * 1024, lastModified: 1 }
    ] })
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(true)
    expect(calls(env, 'folder_share_click')).toEqual([{ room_kind: 'ip' }])
    expect(calls(env, 'folder_share_pick')).toEqual([{ result: 'picked' }])
    expect(calls(env, 'folder_share_scan')).toEqual([{ result: 'ok', files_bucket: '2_5', bytes_bucket: '10_100m', quota_exceeded: 'no' }])
    const start = calls(env, 'folder_share_start')[0]
    expect(start).toEqual({ files: 2, bytes: 12 * 1024 * 1024, files_bucket: '2_5', bytes_bucket: '10_100m', room_kind: 'ip', result: 'ok', skipped_dup: 'no' })
    expect(JSON.stringify(env.deps.track.mock.calls)).not.toContain(SECRET)
  })

  it('방 종류는 roomKindOf 를 따르고, 없으면 prv 범위는 private', async () => {
    const a = makeEnv({ scope: 'prv:abc' })
    await useFolderShare(a.deps).begin()
    expect(calls(a, 'folder_share_click')).toEqual([{ room_kind: 'private' }])
    const b = makeEnv({ scope: 'prv:abc' })
    b.deps.roomKindOf = () => 'group'
    await useFolderShare(b.deps).begin()
    expect(calls(b, 'folder_share_start')[0].room_kind).toBe('group')
  })

  it('플래그가 꺼져 있으면 click 도 보내지 않는다', async () => {
    const env = makeEnv()
    env.deps.fetchFeatures = async () => []
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(false)
    expect(names(env)).toEqual([])
  })

  it('pick: 취소와 실패', async () => {
    const c = makeEnv({ pickMode: 'null' })
    await useFolderShare(c.deps).begin()
    expect(calls(c, 'folder_share_pick')).toEqual([{ result: 'cancel' }])
    expect(calls(c, 'folder_share_scan')).toEqual([])
    const f = makeEnv({ pickMode: 'throw' })
    await useFolderShare(f.deps).begin()
    expect(calls(f, 'folder_share_pick')).toEqual([{ result: 'fail' }])
    expect(calls(f, 'folder_share_error')).toEqual([{ code: 'PICK_FAILED' }])
  })

  it('scan: empty, too_many, fail', async () => {
    const e = makeEnv({ files: [] })
    await useFolderShare(e.deps).begin()
    expect(calls(e, 'folder_share_scan')[0]).toMatchObject({ result: 'empty', files_bucket: '0' })
    expect(calls(e, 'folder_share_start')).toEqual([])
    const t = makeEnv({ overLimit: true })
    await useFolderShare(t.deps).begin()
    expect(calls(t, 'folder_share_scan')[0]).toMatchObject({ result: 'too_many' })
    const f = makeEnv({ scanError: 'AbortError' })
    await useFolderShare(f.deps).begin()
    expect(calls(f, 'folder_share_scan')).toEqual([{ result: 'fail', files_bucket: '0', bytes_bucket: 'lt10m', quota_exceeded: 'no' }])
    expect(calls(f, 'folder_share_error')).toEqual([{ code: 'SCAN_FAILED' }])
  })

  it('scan: 남은 한도를 넘으면 quota_exceeded yes', async () => {
    const env = makeEnv()
    env.deps.getDailyRemaining = () => 5
    await useFolderShare(env.deps).begin()
    expect(calls(env, 'folder_share_scan')[0].quota_exceeded).toBe('yes')
  })

  it('start: 일부만 올라가면 partial, 모두 실패하면 fail', async () => {
    const files = [
      { relPath: 'a.txt', parts: ['d'], size: 1, lastModified: 1 },
      { relPath: 'b.txt', parts: ['d'], size: 1, lastModified: 1 }
    ]
    const p = makeEnv({ files, failUpload: ['b.txt'] })
    await useFolderShare(p.deps).begin()
    expect(calls(p, 'folder_share_start')[0]).toMatchObject({ files: 1, result: 'partial', files_bucket: '1' })
    const f = makeEnv({ files, failUpload: true })
    await useFolderShare(f.deps).begin()
    expect(calls(f, 'folder_share_start')[0]).toMatchObject({ files: 0, result: 'fail', files_bucket: '0' })
  })

  it('start: 업로드가 예외면 result fail 과 folder_share_error 를 같이 보낸다', async () => {
    const env = makeEnv({ uploadThrows: true })
    await useFolderShare(env.deps).begin()
    expect(calls(env, 'folder_share_start')[0]).toMatchObject({ result: 'fail', files: 0, files_bucket: '1', room_kind: 'ip' })
    expect(calls(env, 'folder_share_error')).toEqual([{ code: 'UPLOAD_FAILED' }])
  })

  it('start: 방에 같은 내용이 있어 건너뛰면 skipped_dup yes', async () => {
    const env = makeEnv()
    env.deps.fetchFeatures = async () => ['folder-share', 'content-hash']
    env.deps.contentHash = async () => 'h1'
    env.deps.roomHashes = () => new Map([['h1', [{ fileName: 'other', folderId: null }]]])
    await useFolderShare(env.deps).begin()
    expect(calls(env, 'folder_share_start')[0]).toMatchObject({ files: 0, skipped_dup: 'yes', result: 'ok' })
  })
})

describe('폴더 공유 측정: 끝', () => {
  async function live(over) {
    const env = makeEnv(over)
    const fs = useFolderShare(env.deps)
    expect(await fs.begin()).toBe(true)
    return { env, fs }
  }

  it('network_changed, stop 도 같이 간다', async () => {
    const { env, fs } = await live()
    env.clock += 2 * MIN
    env.ipRoom = 'other-room'
    await fs.onReconnected()
    expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'network_changed', duration_bucket: '1_10m' }])
    expect(calls(env, 'folder_share_stop')).toEqual([{}])
  })

  it('left_room (그룹 방에서 나감)', async () => {
    const { env, fs } = await live({ scope: 'prv:x' })
    env.joined = false
    await fs.onReconnected()
    expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'left_room', duration_bucket: 'lt1m' }])
  })

  it('access_lost (폴더 접근 권한을 잃음)', async () => {
    const { env, fs } = await live()
    env.scanError = 'NotAllowedError'
    await fs.tick()
    expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'access_lost', duration_bucket: 'lt1m' }])
    expect(calls(env, 'folder_share_error')).toEqual([])
  })

  it('replaced (새 폴더로 바꿈)', async () => {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await fs.begin()
    env.clock += 30 * MIN
    await fs.begin()
    expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'replaced', duration_bucket: '10_60m' }])
    expect(calls(env, 'folder_share_start')).toHaveLength(2)
  })

  it('other_tab (다른 탭이 잠금을 가져감)', async () => {
    let rejectLock
    const locks = {
      request: vi.fn((name, opt, cb) => {
        const held = Promise.resolve(cb())
        return new Promise((resolve, reject) => { rejectLock = reject; held.then(() => {}) })
      })
    }
    vi.stubGlobal('navigator', { locks })
    try {
      const { env } = await live()
      rejectLock(new Error('stolen'))
      await Promise.resolve(); await Promise.resolve()
      expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'other_tab', duration_bucket: 'lt1m' }])
    } finally { vi.unstubAllGlobals() }
  })

  it('page_leave 는 beacon 으로 한 번만 보내고, 이후 endShare 는 중복 보고하지 않는다', async () => {
    const { env, fs } = await live()
    env.clock += 61 * MIN
    env.listeners.pagehide({ persisted: false })
    expect(calls(env, 'folder_share_end')).toEqual([{ reason: 'page_leave', duration_bucket: '1_3h', transport_type: 'beacon' }])
    env.listeners.pagehide?.({ persisted: false })
    env.ipRoom = 'x'
    await fs.onReconnected()
    expect(calls(env, 'folder_share_end')).toHaveLength(1)
  })

  it('pagehide persisted(뒤로 가기 캐시)는 끝으로 보지 않는다', async () => {
    const { env } = await live()
    env.listeners.pagehide({ persisted: true })
    expect(calls(env, 'folder_share_end')).toEqual([])
  })

  it('끝나면 pagehide 리스너를 뗀다', async () => {
    const { env, fs } = await live()
    env.ipRoom = 'x'
    await fs.onReconnected()
    expect(env.deps.win.removeEventListener).toHaveBeenCalledWith('pagehide', expect.any(Function))
  })
})

describe('폴더 공유 측정: 동기화', () => {
  async function live() {
    const env = makeEnv()
    const fs = useFolderShare(env.deps)
    await fs.begin()
    return { env, fs }
  }
  const touch = async (env, fs, files) => {
    env.files = files
    await fs.tick(); await vi.advanceTimersByTimeAsync(STABLE_MS + 10)
  }
  const F = (rel, lm) => ({ relPath: rel, parts: ['d'], size: 5, lastModified: lm })

  it('변경이 없으면 보내지 않는다', async () => {
    const { env, fs } = await live()
    env.clock += 30 * MIN
    await fs.tick()
    expect(calls(env, 'folder_share_sync')).toEqual([])
  })

  it('변경이 있어도 10분 안에는 모아 두고, 10분이 지난 뒤 변경에서 한 번 보낸다', async () => {
    const { env, fs } = await live()
    env.clock += 1 * MIN
    await touch(env, fs, [{ relPath: 'a.txt', parts: ['d'], size: 10, lastModified: 1 }, F('b.txt', 1)])
    await touch(env, fs, [{ relPath: 'a.txt', parts: ['d'], size: 10, lastModified: 1 }, F('b.txt', 1), F('c.txt', 1)])
    expect(calls(env, 'folder_share_sync')).toEqual([])
    env.clock += 10 * MIN
    await touch(env, fs, [F('b.txt', 1), F('c.txt', 1)])
    expect(calls(env, 'folder_share_sync')).toEqual([{ changes_bucket: '2_5', result: 'ok' }])
  })

  it('끝낼 때 남은 변경을 함께 보낸다', async () => {
    const { env, fs } = await live()
    env.clock += 1 * MIN
    await touch(env, fs, [{ relPath: 'a.txt', parts: ['d'], size: 10, lastModified: 1 }, F('b.txt', 1)])
    expect(calls(env, 'folder_share_sync')).toEqual([])
    env.ipRoom = 'other'
    await fs.onReconnected()
    expect(calls(env, 'folder_share_sync')).toEqual([{ changes_bucket: '1', result: 'ok' }])
    expect(names(env).indexOf('folder_share_sync')).toBeLessThan(names(env).indexOf('folder_share_end'))
  })

  it('동기화 실패는 result fail 로 모아 보낸다', async () => {
    const { env, fs } = await live()
    env.clock += 11 * MIN
    env.scanError = 'UnknownError'
    await fs.tick()
    expect(calls(env, 'folder_share_sync')).toEqual([{ changes_bucket: '0', result: 'fail' }])
    expect(calls(env, 'folder_share_error')).toEqual([{ code: 'SYNC_FAILED' }])
  })
})
