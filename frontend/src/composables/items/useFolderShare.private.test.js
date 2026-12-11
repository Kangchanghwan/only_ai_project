import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useFolderShare } from './useFolderShare'

const PRV = 'prv-g-' + 'a'.repeat(24)
const SCOPE = `prv:${PRV}`

function makeDeps(over = {}) {
  const env = { scope: SCOPE, uploaded: [], registered: [], joined: true, ...over.env }
  const handle = { name: '비밀폴더' }
  const deps = {
    win: { location: { search: '' }, showDirectoryPicker() {} },
    fetchFeatures: vi.fn(async () => over.features ?? ['folder-share', 'folder-share-private']),
    idb: { clear: vi.fn(async () => true) },
    getScope: () => env.scope,
    getIpRoomId: () => 'ip-room-1',
    getRoomId: (scope) => (scope === 'ip' ? 'ip-room-1' : scope === SCOPE ? PRV : null),
    isJoined: () => env.joined,
    pick: vi.fn(async () => handle),
    scan: vi.fn(async () => ({
      entries: [{ relPath: 'a.txt', pathParts: ['비밀폴더'], file: { name: 'a.txt', size: 5, lastModified: 1 } }],
      excluded: 0, excludedNames: [], overLimit: false, totalBytes: 5
    })),
    watch: vi.fn(() => () => {}),
    genId: () => 'AbCdEfGhIj12',
    upload: vi.fn(async (files, opts) => {
      for (const file of files) {
        env.uploaded.push({ roomId: opts.roomId, scope: opts.scope, folder: opts.folder(file) })
        opts.onResult(file, { fileName: 'lock-1' })
      }
    }),
    encryptRoot: vi.fn(async ({ root }) => `enc(${root.length}).xxxxxxxxxxxxxxxxxxxx`),
    register: vi.fn(async (p) => { env.registered.push(p) }),
    unregister: vi.fn(),
    deleteFile: vi.fn(),
    listServerNames: vi.fn(async () => new Set(['lock-1'])),
    canStart: () => null,
    track: vi.fn()
  }
  return { env, deps }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useFolderShare 그룹·1:1 방', () => {
  it('scopeAvailability: prv 는 features 에 folder-share-private 이 있어야 ok, global 은 금지', async () => {
    const on = useFolderShare(makeDeps().deps)
    await on.ready
    expect(on.scopeAvailability(SCOPE)).toBe('ok')
    expect(on.scopeAvailability('ip')).toBe('ok')
    expect(on.scopeAvailability('global')).toBe('global')
    const old = useFolderShare(makeDeps({ features: ['folder-share'] }).deps)
    await old.ready
    expect(old.scopeAvailability(SCOPE)).toBe('private')
  })

  it('prv 범위 begin → 그 방(roomId)으로 업로드, register 에는 er 만 (평문 root 없음)', async () => {
    const { env, deps } = makeDeps()
    const fs = useFolderShare(deps)
    expect(await fs.begin()).toBe(true)
    expect(env.uploaded).toEqual([{ roomId: PRV, scope: SCOPE, folder: { id: 'AbCdEfGhIj12', path: ['비밀폴더'], root: '비밀폴더' } }])
    expect(env.registered).toHaveLength(1)
    expect(env.registered[0]).toEqual({ roomId: PRV, folderId: 'AbCdEfGhIj12', er: expect.any(String) })
    expect(JSON.stringify(env.registered)).not.toContain('비밀폴더')
    expect('root' in env.registered[0]).toBe(false)
  })

  it('재연결: 방에 그대로 있으면 다시 등록, 나갔으면 공유를 끝낸다', async () => {
    const { env, deps } = makeDeps()
    const fs = useFolderShare(deps)
    await fs.begin()
    await fs.onReconnected()
    expect(env.registered).toHaveLength(2)
    env.joined = false
    await fs.onReconnected()
    expect(fs.state.value).toBe('idle')
    expect(deps.unregister).toHaveBeenCalledWith({ roomId: PRV, folderId: 'AbCdEfGhIj12' })
  })

  it('global 범위에서는 시작하지 않는다', async () => {
    const { env, deps } = makeDeps({ env: { scope: 'global' } })
    const fs = useFolderShare(deps)
    expect(await fs.begin()).toBe(false)
    expect(deps.pick).not.toHaveBeenCalled()
    expect(env.uploaded).toEqual([])
  })

  it('백엔드가 prv 를 지원하지 않으면 시작하지 않는다', async () => {
    const { deps } = makeDeps({ features: ['folder-share'] })
    const fs = useFolderShare(deps)
    expect(await fs.begin()).toBe(false)
    expect(deps.pick).not.toHaveBeenCalled()
  })

  it('ip 범위는 기존대로: ip 방, root 평문 등록', async () => {
    const { env, deps } = makeDeps({ env: { scope: 'ip' } })
    const fs = useFolderShare(deps)
    expect(await fs.begin()).toBe(true)
    expect(env.uploaded[0].roomId).toBe('ip-room-1')
    expect(env.registered).toEqual([{ roomId: 'ip-room-1', folderId: 'AbCdEfGhIj12', root: '비밀폴더' }])
    expect(deps.encryptRoot).not.toHaveBeenCalled()
  })
})
