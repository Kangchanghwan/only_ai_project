import { describe, it, expect, vi } from 'vitest'
import { ref, nextTick } from 'vue'
import { useReceiveFolder, sanitizeSegment, numberedName } from './useReceiveFolder'

/** 가짜 폴더 핸들 */
function makeDir(existing = []) {
  const files = new Map(existing.map((n) => [n, 'orig']))
  const dirs = new Map()
  const dir = {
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
            async abort() { dir.aborted = (dir.aborted || 0) + 1 }
          }
        }
      }
    }
  }
  return dir
}
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)) }

function setup(over = {}) {
  const files = ref(over.files || [])
  const scope = ref('ip')
  const room = ref('r1')
  const root = over.root || makeDir()
  const win = { showDirectoryPicker() {}, addEventListener: vi.fn((e, f) => { win.handlers[e] = f }), removeEventListener: vi.fn(), handlers: {} }
  const deps = {
    win, isMobile: false,
    getScope: () => scope.value, getRoomId: () => room.value, getFiles: () => files.value,
    pick: async () => root,
    fetchToWriter: vi.fn(async (u, write) => { await write(new TextEncoder().encode('blob:' + u)) }),
    prepareLocked: vi.fn(async (f) => ({ name: 'sec-' + f.name })),
    decryptToWriter: vi.fn(async (e, write) => { await write(new TextEncoder().encode('dec:' + e.name)) }),
    ...over.deps
  }
  const rf = useReceiveFolder(deps)
  return { rf, files, scope, room, root, deps, win }
}
const F = (name, extra = {}) => ({ name, url: 'u/' + name, size: 1, created: 'c1', roomId: 'r1', ...extra })

describe('경로·이름 정리', () => {
  it('구분자·제어문자 제거, .. 금지', () => {
    expect(sanitizeSegment('a/b\\c\u0001d')).toBe('abcd')
    expect(sanitizeSegment('..')).toBe('_')
    expect(sanitizeSegment('')).toBe('_')
  })
  it('충돌 이름', () => {
    expect(numberedName('a.txt', 1)).toBe('a (1).txt')
    expect(numberedName('noext', 2)).toBe('noext (2)')
  })
})

describe('useReceiveFolder', () => {
  it('폴더 구조대로 저장, 낱개는 바로 아래', async () => {
    const { rf, root } = setup({ files: [F('a.txt', { folder: { id: 'f', path: ['root', 'sub'], root: 'root' } }), F('b.txt')] })
    await rf.start(); await flush()
    expect(root.dirs.get('root').dirs.get('sub').files.get('a.txt')).toBe('blob:u/a.txt')
    expect(root.files.get('b.txt')).toBe('blob:u/b.txt')
    expect(rf.done.value).toBe(2)
  })
  it('원래 있던 파일은 덮어쓰지 않고 이름 (1)', async () => {
    const { rf, root } = setup({ files: [F('a.txt')], root: makeDir(['a.txt']) })
    await rf.start(); await flush()
    expect(root.files.get('a.txt')).toBe('orig')
    expect(root.files.get('a (1).txt')).toBe('blob:u/a.txt')
  })
  it('이번 세션에 쓴 파일이 바뀌면 덮어쓰기', async () => {
    const { rf, root, files } = setup({ files: [F('a.txt')] })
    await rf.start(); await flush()
    files.value = [F('a.txt', { created: 'c2' })]
    await nextTick(); await flush()
    expect(root.files.size).toBe(1)
    expect(root.files.get('a.txt')).toBe('blob:u/a.txt')
  })
  it('새 파일은 자동 저장, 삭제는 무시', async () => {
    const { rf, root, files } = setup({ files: [F('a.txt')] })
    await rf.start(); await flush()
    files.value = [F('n.txt')] // a.txt 는 원본에서 삭제됨
    await flush()
    expect(root.files.get('n.txt')).toBe('blob:u/n.txt')
    expect(root.files.has('a.txt')).toBe(true)
  })
  it('탭 종료·방 변경 뒤에는 저장 0', async () => {
    const t1 = setup({ files: [] })
    await t1.rf.start()
    t1.win.handlers.pagehide()
    t1.files.value = [F('x.txt')]; await flush()
    expect(t1.root.files.size).toBe(0)
    expect(t1.rf.state.value).toBe('idle')
    const t2 = setup({ files: [] })
    await t2.rf.start()
    t2.room.value = 'r2'; t2.files.value = [F('y.txt', { roomId: 'r2' })]; await flush()
    expect(t2.root.files.size).toBe(0)
    expect(t2.rf.state.value).toBe('idle')
  })
  it('잠금 열쇠 없는 파일은 건너뜀, 있는 파일은 복호화', async () => {
    const { rf, root } = setup({
      files: [F('L1', { locked: true }), F('L2', { locked: true })],
      deps: { prepareLocked: vi.fn(async (f) => { if (f.name === 'L1') throw Object.assign(new Error('x'), { code: 'NEED_PASSWORD' }); return { name: 'secret.txt' } }) }
    })
    await rf.start(); await flush()
    expect(rf.skipped.value).toBe(1)
    expect(root.files.get('secret.txt')).toBe('dec:secret.txt')
  })
  it('실패는 3번 재시도 후 개수 표시', async () => {
    const fetchToWriter = vi.fn(async () => { throw new Error('x') })
    const { rf } = setup({ files: [F('a.txt')], deps: { fetchToWriter } })
    await rf.start(); await flush()
    expect(fetchToWriter).toHaveBeenCalledTimes(3)
    expect(rf.failed.value).toBe(1)
  })
  it('버튼 노출 조건', () => {
    expect(setup().rf.available.value).toBe(true)
    const g = setup(); g.scope.value = 'global'; expect(g.rf.available.value).toBe(false)
    expect(setup({ deps: { isMobile: true } }).rf.available.value).toBe(false)
    expect(setup({ deps: { win: {} } }).rf.available.value).toBe(false)
  })
})

describe('useReceiveFolder 스트리밍 쓰기', () => {
  it('600MB 상당을 흘려도 Blob 없이 조각마다 쓰고 전체 버퍼를 만들지 않는다', async () => {
    const CH = 8 * 1024 * 1024
    const N = 75 // 600MB
    let total = 0, maxChunk = 0
    const dir = makeDir()
    const origGet = dir.getFileHandle.bind(dir)
    dir.getFileHandle = async (n, o) => {
      const h = await origGet(n, o)
      return { ...h, async createWritable() { return { async write(b) { total += b.length; maxChunk = Math.max(maxChunk, b.length) }, async close() {}, async abort() {} } } }
    }
    const chunk = new Uint8Array(CH)
    const fetchToWriter = vi.fn(async (u, write) => { for (let i = 0; i < N; i++) await write(chunk) })
    const OrigBlob = globalThis.Blob
    let blobs = 0
    globalThis.Blob = class extends OrigBlob { constructor(...a) { super(...a); blobs++ } }
    try {
      const { rf } = setup({ files: [F('big.bin', { size: N * CH })], root: dir, deps: { fetchToWriter } })
      await rf.start(); await flush()
      expect(rf.done.value).toBe(1)
    } finally { globalThis.Blob = OrigBlob }
    expect(total).toBe(N * CH)
    expect(maxChunk).toBe(CH)
    expect(blobs).toBe(0)
  })
  it('잠긴 파일도 조각을 이어 써 원본과 같다', async () => {
    const decryptToWriter = vi.fn(async (e, write) => { await write(new TextEncoder().encode('AB')); await write(new TextEncoder().encode('CD')) })
    const { rf, root } = setup({ files: [F('L', { locked: true })], deps: { decryptToWriter, prepareLocked: vi.fn(async () => ({ name: 's.txt', size: 4 })) } })
    await rf.start(); await flush()
    expect(root.files.get('s.txt')).toBe('ABCD')
  })
  it('중간 실패면 abort 하고 파일이 남지 않는다 (재시도 3번 뒤 실패 1)', async () => {
    const fetchToWriter = vi.fn(async (u, write) => { await write(new TextEncoder().encode('half')); throw new Error('net') })
    const { rf, root } = setup({ files: [F('a.txt')], deps: { fetchToWriter } })
    await rf.start(); await flush()
    expect(root.aborted).toBe(3)
    expect(root.files.has('a.txt')).toBe(false)
    expect(rf.failed.value).toBe(1)
  })
  it('같은 이름·같은 내용이면 복사본을 남기지 않는다', async () => {
    const root = makeDir()
    root.files.set('a.txt', 'blob:u/a.txt')
    const { rf } = setup({ files: [F('a.txt', { size: 'blob:u/a.txt'.length })], root })
    await rf.start(); await flush()
    expect([...root.files.keys()]).toEqual(['a.txt'])
    expect(rf.done.value).toBe(1)
  })
  it('같은 이름·다른 내용이면 (1) 로 저장', async () => {
    const root = makeDir()
    root.files.set('a.txt', 'XXXXXXXXXXXX')
    const { rf } = setup({ files: [F('a.txt', { size: 12 })], root })
    await rf.start(); await flush()
    expect(root.files.get('a (1).txt')).toBe('blob:u/a.txt')
  })
})
