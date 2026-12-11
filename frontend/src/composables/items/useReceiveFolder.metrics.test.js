import { describe, it, expect, vi } from 'vitest'
import { ref, nextTick } from 'vue'
import { useReceiveFolder } from './useReceiveFolder'

const SECRET = 'secret-file-name'
const MIN = 60000

function makeDir(existing = {}) {
  const files = new Map(Object.entries(existing))
  const dirs = new Map()
  return {
    files, dirs,
    async getDirectoryHandle(name) { if (!dirs.has(name)) dirs.set(name, makeDir()); return dirs.get(name) },
    async removeEntry(name) { files.delete(name) },
    async getFileHandle(name, opt) {
      if (!files.has(name)) {
        if (!opt?.create) throw Object.assign(new Error('nf'), { name: 'NotFoundError' })
        files.set(name, '')
      }
      return {
        async getFile() { return new Blob([files.get(name)]) },
        async createWritable() {
          const parts = []
          return {
            async write(b) { parts.push(typeof b === 'string' ? b : new TextDecoder().decode(b, { stream: true })) },
            async close() { files.set(name, parts.join('')) },
            async abort() {}
          }
        }
      }
    }
  }
}
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)) }
const F = (name, extra = {}) => ({ name, url: 'u/' + name, size: 1, created: 'c1', roomId: 'r1', ...extra })

function setup(over = {}) {
  const files = ref(over.files || [])
  const scope = ref('ip')
  const room = ref('r1')
  const clock = { t: 5000 }
  const root = over.root || makeDir()
  const win = { showDirectoryPicker() {}, addEventListener: vi.fn((e, f) => { win.handlers[e] = f }), removeEventListener: vi.fn(), handlers: {} }
  const track = vi.fn()
  const deps = {
    win, isMobile: false, track, now: () => clock.t,
    getScope: () => scope.value, getRoomId: () => room.value, getFiles: () => files.value,
    pick: async () => root,
    fetchToWriter: vi.fn(async (u, write) => { await write(new TextEncoder().encode('blob:' + u)) }),
    prepareLocked: vi.fn(async (f) => ({ name: 'sec-' + f.name, size: 1 })),
    decryptToWriter: vi.fn(async (e, write) => { await write(new TextEncoder().encode('dec:' + e.name)) }),
    ...over.deps
  }
  const rf = useReceiveFolder(deps)
  return { rf, files, scope, room, root, deps, win, track, clock }
}
const calls = (env, name) => env.track.mock.calls.filter((c) => c[0] === name).map((c) => c[1])

describe('받기 폴더 측정', () => {
  it('click, start 는 방 종류와 시작 때 방의 파일 수 범주를 보낸다', async () => {
    const env = setup({ files: [F('a.txt'), F('b.txt'), F('x.txt', { roomId: 'other' })] })
    await env.rf.start(); await flush()
    expect(calls(env, 'receive_folder_click')).toEqual([{ room_kind: 'ip' }])
    expect(calls(env, 'receive_folder_start')).toEqual([{ room_kind: 'ip', files_bucket: '2_5' }])
  })

  it('버튼을 쓸 수 없으면 click 도 보내지 않는다', async () => {
    const env = setup()
    env.scope.value = 'global'
    expect(await env.rf.start()).toBe(false)
    expect(env.track).not.toHaveBeenCalled()
  })

  it('first_save 는 실행당 한 번, 끝 보고에 저장 수와 라이브 저장 수가 따로 간다', async () => {
    const env = setup({ files: [F(SECRET), F('b.txt')] })
    await env.rf.start(); await flush()
    expect(calls(env, 'receive_folder_first_save')).toEqual([{}])
    env.files.value = [F(SECRET), F('b.txt'), F('c.txt'), F('d.txt')]
    await nextTick(); await flush()
    expect(calls(env, 'receive_folder_first_save')).toHaveLength(1)
    env.clock.t += 2 * MIN
    env.rf.stop()
    expect(calls(env, 'receive_folder_end')).toEqual([{
      reason: 'user_stop', duration_bucket: '1_10m', saved_bucket: '2_5', live_saved_bucket: '2_5',
      skipped_locked: '0', identical_skipped: 'no', renamed: 'no'
    }])
    expect(JSON.stringify(env.track.mock.calls)).not.toContain(SECRET)
  })

  it('처음 묶음만 저장하면 live_saved_bucket 0', async () => {
    const env = setup({ files: [F('a.txt')] })
    await env.rf.start(); await flush()
    env.rf.stop()
    expect(calls(env, 'receive_folder_end')[0]).toMatchObject({ saved_bucket: '1', live_saved_bucket: '0' })
  })

  it('stop 을 두 번 불러도 end 는 한 번', async () => {
    const env = setup({ files: [] })
    await env.rf.start()
    env.rf.stop(); env.rf.stop()
    expect(calls(env, 'receive_folder_end')).toHaveLength(1)
    expect(calls(env, 'receive_folder_first_save')).toEqual([])
  })

  it('page_leave 는 beacon', async () => {
    const env = setup({ files: [] })
    await env.rf.start()
    env.win.handlers.pagehide()
    expect(calls(env, 'receive_folder_end')).toEqual([expect.objectContaining({ reason: 'page_leave', transport_type: 'beacon', saved_bucket: '0' })])
  })

  it('방이나 범위가 바뀌면 room_changed', async () => {
    const env = setup({ files: [] })
    await env.rf.start()
    env.room.value = 'r2'; await flush()
    expect(calls(env, 'receive_folder_end')).toEqual([expect.objectContaining({ reason: 'room_changed' })])
  })

  it('다른 탭이 잠금을 가져가면 other_tab', async () => {
    let rejectLock
    vi.stubGlobal('navigator', { locks: { request: vi.fn((n, o, cb) => { cb(); return new Promise((_, rej) => { rejectLock = rej }) }) } })
    try {
      const env = setup({ files: [] })
      await env.rf.start()
      rejectLock(new Error('stolen')); await flush()
      expect(calls(env, 'receive_folder_end')).toEqual([expect.objectContaining({ reason: 'other_tab' })])
    } finally { vi.unstubAllGlobals() }
  })

  it('실행 중에 다시 시작하면 이전 실행은 other 로 끝난다', async () => {
    const env = setup({ files: [] })
    await env.rf.start(); await env.rf.start()
    expect(calls(env, 'receive_folder_end')).toEqual([expect.objectContaining({ reason: 'other' })])
    expect(calls(env, 'receive_folder_start')).toHaveLength(2)
  })

  it('잠긴 파일 건너뜀, 같은 파일 건너뜀, 이름 바꿈이 end 에 반영된다', async () => {
    const needPw = vi.fn(async (f) => { if (f.name === 'lock.txt') throw Object.assign(new Error('x'), { code: 'NEED_PASSWORD' }); return { name: f.name, size: 1 } })
    const env = setup({
      files: [F('lock.txt', { locked: true }), F('same.txt', { size: 15 }), F('keep.txt')],
      root: makeDir({ 'same.txt': 'blob:u/same.txt', 'keep.txt': 'orig-other' }),
      deps: { prepareLocked: needPw }
    })
    await env.rf.start(); await flush()
    env.rf.stop()
    expect(calls(env, 'receive_folder_end')[0]).toMatchObject({ skipped_locked: '1', identical_skipped: 'yes', renamed: 'yes', saved_bucket: '1' })
  })

  it('오류는 코드와 locked 로 보내고, 같은 코드는 한 실행에 한 번만', async () => {
    const env = setup({
      files: [F('a.txt'), F('b.txt'), F('c.txt', { locked: true })],
      deps: {
        fetchToWriter: vi.fn(async () => { throw new TypeError(SECRET) }),
        decryptToWriter: vi.fn(async () => { throw Object.assign(new Error(SECRET), { name: 'OperationError' }) })
      }
    })
    await env.rf.start(); await flush()
    const errs = calls(env, 'receive_folder_error')
    expect(errs).toHaveLength(2)
    expect(errs).toContainEqual({ code: 'network', locked: 'no' })
    expect(errs).toContainEqual({ code: 'decrypt', locked: 'yes' })
    expect(env.rf.failed.value).toBe(3)
    expect(JSON.stringify(env.track.mock.calls)).not.toContain(SECRET)
  })

  it('이름을 다 쓴 경우 name_exhausted, 쓰기 오류는 write', async () => {
    const full = {}
    full['a.txt'] = 'orig'
    for (let n = 1; n < 1000; n++) full[`a (${n}).txt`] = 'orig'
    const env = setup({ files: [F('a.txt')], root: makeDir(full) })
    await env.rf.start(); await flush()
    expect(calls(env, 'receive_folder_error')).toEqual([{ code: 'name_exhausted', locked: 'no' }])
    const w = setup({ files: [F('b.txt')], deps: { fetchToWriter: vi.fn(async () => { throw Object.assign(new Error('q'), { name: 'QuotaExceededError' }) }) } })
    await w.rf.start(); await flush()
    expect(calls(w, 'receive_folder_error')).toEqual([{ code: 'write', locked: 'no' }])
  })

  it('start 직후 오류 보고는 새 실행에서 다시 보낼 수 있다', async () => {
    const deps = { fetchToWriter: vi.fn(async () => { throw new TypeError('x') }) }
    const env = setup({ files: [F('a.txt')], deps })
    await env.rf.start(); await flush()
    await env.rf.start(); await flush()
    expect(calls(env, 'receive_folder_error')).toHaveLength(2)
  })
})
