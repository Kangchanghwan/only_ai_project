/**
 * 폴더 공유 엔진 (웹 useFolderShare 의 터미널판). 그룹 방 전용.
 *  - 서버 이벤트: folder-register(er) / folder-unregister, 파일은 잠금 업로드에 폴더 {id, ep} 를 붙이고 file-uploaded 를 50개씩 묶어 알린다
 *  - 2초마다 스캔 → diffFolder → 크기·수정 시각이 두 번 연속 같을 때(안정)만 올린다 (처음 시작할 때는 바로)
 *  - 올리기 전에 방에 같은 지문이 있으면 건너뛴다 (isCopyOfOther, 웹과 같은 규칙)
 *  - 10분마다 서버에서 사라진 파일을 다시 올린다 (verify)
 *  - 진행 기록(폴더 ID·올린 파일)을 저장해 두어, 재시작해도 같은 폴더로 이어 간다
 */
import path from 'node:path'
import { diffFolder } from '../../frontend/src/utils/folderDiff.js'
import { isCopyOfOther } from '../../frontend/src/utils/folderDedupe.js'
import { makeFolderEp, makeFolderEr } from '../../frontend/src/utils/privateFolder.js'
import { ctPartCount } from '../../frontend/src/utils/lockCrypto.js'
import { scanDir, FOLDER_MAX_FILES } from './files.js'
import { uploadLockedFile, contentHash } from './transfer.js'
import { CliError, newFolderId, mapLimit } from './util.js'

export const SCAN_MS = 2000
export const VERIFY_MS = 10 * 60 * 1000
export const PRESIGN_BATCH = 50
const MAX_RETRY = 3

const sigOf = (file) => `${file.size}:${file.lastModified}`

export class Sharer {
  /**
   * @param {{api:object, session:import('./net.js').Session, ctx:object, config:import('./config.js').Config, dir:string,
   *          log:(line:string)=>void, t:Function, features:string[]}} o
   */
  constructor(o) {
    Object.assign(this, o)
    this.abs = path.resolve(o.dir)
    this.roomId = o.ctx.roomId
    this.entries = {}
    this.folderId = ''
    this.root = ''
    this.lastSeen = new Map()
    this.failures = new Map()
    this.stopped = false
    this.timer = null
    this.verifyTimer = null
    this.ticking = false
    this.first = true
    this.stateFile = o.config.statePath('share', this.roomId, this.abs)
  }

  /** 지문이 같은 파일을 이 폴더가 이미 갖고 있는지 (sync 가 받기에서 같은 내용을 다시 받지 않게) */
  hasLocalHash(h) {
    if (!h) return false
    return Object.values(this.entries).some((e) => e.h === h)
  }

  persist() {
    this.config.saveState(this.stateFile, { folderId: this.folderId, root: this.root, entries: this.entries })
  }

  async start() {
    const { t } = this
    let first
    try { first = await scanDir(this.abs) } catch (e) {
      if (e?.code === 'BAD_ROOT') throw new CliError(t('shareBadRoot'), 'BAD_ROOT')
      if (e?.code === 'ENOTDIR') throw new CliError(t('shareNotDir', { path: this.abs }), 'NOT_DIR')
      throw e
    }
    if (first.overLimit) throw new CliError(t('shareTooMany', { max: FOLDER_MAX_FILES }), 'TOO_MANY')
    this.root = first.root
    const saved = this.config.loadState(this.stateFile)
    if (saved?.folderId && saved.root === this.root) { this.folderId = saved.folderId; this.entries = saved.entries || {} } else this.folderId = newFolderId()
    if (first.entries.length === 0 && Object.keys(this.entries).length === 0) throw new CliError(t('shareEmpty'), 'EMPTY')
    this.er = await makeFolderEr(this.ctx.lock.encKey, this.root)
    if (!this.er) throw new CliError(t('shareBadRoot'), 'BAD_ROOT')
    await this.register()
    this.session.onReady(() => this.register())
    this.log(t('shareStart', { dir: this.abs, room: this.roomName || this.roomId, count: first.entries.length }))
    await this.tick(first)
    this.first = false
    this.loop()
    this.verifyTimer = setInterval(() => { void this.verify() }, VERIFY_MS)
    this.verifyTimer.unref?.()
  }

  async register() {
    try { await this.session.emitAck('folder-register', { roomId: this.roomId, folderId: this.folderId, er: this.er }) } catch { /* 재연결 때 다시 보낸다 */ }
  }

  loop() {
    if (this.stopped) return
    this.timer = setTimeout(async () => {
      try { await this.tick() } catch (e) { this.log(`scan error: ${e?.message || e}`) }
      this.loop()
    }, SCAN_MS)
  }

  async stop() {
    if (this.stopped) return
    this.stopped = true
    clearTimeout(this.timer)
    clearInterval(this.verifyTimer)
    this.persist()
    try { await this.session.emitAck('folder-unregister', { roomId: this.roomId, folderId: this.folderId }, 2000) } catch { /* 서버가 끊김으로 처리 */ }
  }

  /** 방의 현재 파일 중 지문이 있는 것: Map<h, [{fileName, folderId|null}]> */
  async roomHashes() {
    const map = new Map()
    for (const f of await this.api.listFiles(this.roomId)) {
      if (!f.h) continue
      const list = map.get(f.h) || []
      list.push({ fileName: f.name, folderId: f.folder?.id || null })
      map.set(f.h, list)
    }
    return map
  }

  async splitDuplicates(items) {
    if (!this.features.includes('content-hash')) return { send: items, dup: [] }
    let room
    try { room = await this.roomHashes() } catch { return { send: items, dup: [] } }
    if (room.size === 0) return { send: items, dup: [] }
    const relOf = new Map(Object.entries(this.entries).filter(([, e]) => e && e.fileName).map(([rel, e]) => [e.fileName, rel]))
    const send = []
    const dup = []
    for (const it of items) {
      let h = null
      try { h = await contentHash(it.file, this.ctx.hashKey) } catch { h = null }
      it.h = h
      const hit = h ? room.get(h) : null
      if (hit && hit.some((x) => isCopyOfOther(x, { folderId: this.folderId, root: this.root, relPath: it.relPath, relOf }))) dup.push(it)
      else send.push(it)
    }
    return { send, dup }
  }

  async uploadItems(allItems) {
    const { t } = this
    const { send, dup } = await this.splitDuplicates(allItems)
    for (const it of dup) {
      this.entries[it.relPath] = { size: it.file.size, lastModified: it.file.lastModified, skipped: true, ...(it.h ? { h: it.h } : {}) }
      this.failures.delete(it.relPath)
      this.log(t('shareSkip', { path: it.relPath }))
    }
    let ok = 0
    for (let i = 0; i < send.length; i += PRESIGN_BATCH) {
      const chunk = send.slice(i, i + PRESIGN_BATCH)
      const batch = []
      const one = async (it) => {
        const h = it.h !== undefined ? it.h : await contentHash(it.file, this.ctx.hashKey).catch(() => null)
        const ep = await makeFolderEp(this.ctx.lock.encKey, it.pathParts, this.root)
        const folder = ep ? { id: this.folderId, ep } : undefined
        const res = await uploadLockedFile({ api: this.api, ctx: this.ctx, file: it.file, h, folder })
        this.entries[it.relPath] = { size: it.file.size, lastModified: it.file.lastModified, fileName: res.id, ...(h ? { h } : {}) }
        this.failures.delete(it.relPath)
        batch.push({ fileName: res.id, locked: true, size: res.size, created: new Date().toISOString(), ...(h ? { h } : {}), ...(ep ? { folder: { id: this.folderId, ep, status: 'live' } } : {}) })
        this.log(t('shareUp', { path: it.relPath }))
        ok++
      }
      // 한 조각짜리 작은 파일은 몇 개씩 함께, 여러 조각짜리 큰 파일은 하나씩 (웹과 같다)
      const small = chunk.filter((it) => ctPartCount(it.file.size) <= 1)
      const large = chunk.filter((it) => ctPartCount(it.file.size) > 1)
      const run = async (list, n) => {
        const results = await mapLimit(list, n, one)
        results.forEach((r, idx) => {
          if (r.ok) return
          const it = list[idx]
          const sig = sigOf(it.file)
          const prev = this.failures.get(it.relPath)
          this.failures.set(it.relPath, { sig, n: prev && prev.sig === sig ? prev.n + 1 : 1 })
          this.log(t('shareFail', { path: it.relPath, msg: r.error?.message || String(r.error) }))
        })
      }
      await run(small, 3)
      await run(large, 1)
      if (batch.length) await this.session.publish({ type: 'file-uploaded', roomId: this.roomId, files: batch }, this.roomId)
      this.persist()
    }
    return ok
  }

  async deleteMany(names) {
    await mapLimit(names, 4, async (name) => {
      try {
        await this.api.deleteLocked(this.roomId, name, this.ctx.lock.verifier)
      } catch (e) {
        if (e?.status !== 404) { this.log(`delete failed: ${e?.message || e}`); return }
      }
      await this.session.publish({ type: 'file-deleted', fileName: name, roomId: this.roomId }, this.roomId)
    })
  }

  /** 스캔 → 비교 → 반영. first 가 오면 그 스캔을 쓰고 안정 대기 없이 올린다 */
  async tick(firstScan) {
    if (this.ticking || this.stopped) return
    this.ticking = true
    try {
      const result = firstScan || await scanDir(this.abs)
      if (this.stopped) return
      const { add, change, remove } = diffFolder(this.entries, result.entries)
      const stable = []
      for (const item of [...add, ...change]) {
        const sig = sigOf(item.file)
        const f = this.failures.get(item.relPath)
        if (f && f.sig === sig && f.n >= MAX_RETRY) continue
        if (this.first || this.lastSeen.get(item.relPath) === sig) stable.push(item)
      }
      this.lastSeen.clear()
      for (const item of result.entries) this.lastSeen.set(item.relPath, sigOf(item.file))

      if (stable.length) {
        const old = stable.filter((it) => this.entries[it.relPath]?.fileName).map((it) => ({ relPath: it.relPath, fileName: this.entries[it.relPath].fileName }))
        await this.uploadItems(stable)
        // 새 파일이 올라간 뒤 이전 버전을 지운다
        const stale = old.filter((o) => this.entries[o.relPath] && this.entries[o.relPath].fileName !== o.fileName).map((o) => o.fileName)
        if (stale.length) await this.deleteMany(stale)
      }
      // 폴더가 한도를 넘어 일부만 읽었으면 지우지 않는다 (안 읽은 파일을 사라진 것으로 오해하지 않게)
      if (remove.length && !result.overLimit) {
        await this.deleteMany(remove.filter((r) => r.fileName).map((r) => r.fileName))
        for (const r of remove) { delete this.entries[r.relPath]; this.log(this.t('shareDel', { path: r.relPath })) }
        this.persist()
      }
    } finally {
      this.ticking = false
    }
  }

  /** 10분마다: 기록에는 있는데 서버에 없는 파일(수명 만료 등)을 다시 올린다 */
  async verify() {
    if (this.stopped) return
    try {
      const names = new Set((await this.api.listFiles(this.roomId)).map((f) => f.name))
      let lost = 0
      for (const [rel, e] of Object.entries(this.entries)) {
        if (e.skipped) continue
        if (!names.has(e.fileName)) { delete this.entries[rel]; lost++ }
      }
      if (lost) {
        this.persist()
        this.lastSeen.clear()
        const result = await scanDir(this.abs)
        for (const item of result.entries) this.lastSeen.set(item.relPath, sigOf(item.file))
        await this.tick()
      }
    } catch { /* 다음 주기에 다시 */ }
  }
}

