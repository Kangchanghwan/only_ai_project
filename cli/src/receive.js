/**
 * 받기 폴더 엔진 (웹 useReceiveFolder 의 터미널판). 그룹 방 전용.
 *  - 방의 모든 파일을 폴더 구조(폴더 공유 경로)대로 내려받고, 새로 올라오거나 바뀐 파일을 자동으로 저장한다
 *  - 이름이 겹치면 `이름 (1).확장자`. 같은 이름·같은 내용(지문)이면 건너뛴다
 *  - 원본에서 지워진 파일은 내 폴더에서 지우지 않는다
 *  - 받은 파일은 임시 파일에 쓰고 끝나면 이름을 바꿔 놓는다 (실패하면 임시 파일 삭제)
 *  - 터미널 보강: 같은 폴더·경로·이름으로 새 버전이 오면, 내가 손대지 않은 파일(크기·수정 시각 그대로)은 덮어쓴다.
 *    손댄 파일은 지키고 번호 붙은 복사본으로 받는다. 받은 기록은 저장해 재시작해도 다시 받지 않는다
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { resolveFolder } from '../../frontend/src/utils/privateFolder.js'
import { sanitizeSegment } from '../../frontend/src/utils/receivePath.js'
import { computeFingerprint, hmacFingerprint, createFingerprinter } from '../../frontend/src/utils/contentFingerprintCore.js'
import { decryptToWriter } from '../../frontend/src/services/lockedStream.js'
import { clampFileName } from '../../frontend/src/utils/lockCrypto.js'
import { DiskFile } from './files.js'
import { prepareLocked, freeName } from './transfer.js'
import { mapLimit } from './util.js'

export const RECEIVE_CONCURRENCY = 3
export const RECEIVE_MAX_TRY = 3
export const RESYNC_MS = 60 * 1000

export class Receiver {
  /**
   * @param {{api:object, session:import('./net.js').Session, ctx:object, config:import('./config.js').Config, dir:string,
   *          log:(line:string)=>void, t:Function, myFolderId?:()=>string, hasLocalHash?:(h:string)=>boolean}} o
   */
  constructor(o) {
    Object.assign(this, o)
    this.abs = path.resolve(o.dir)
    this.roomId = o.ctx.roomId
    this.stateFile = o.config.statePath('receive', this.roomId, this.abs)
    const saved = o.config.loadState(this.stateFile)
    /** 논리 키(폴더·경로·이름 또는 파일 ID) → { id, rel, size, mtimeMs, h } */
    this.files = saved?.files || {}
    this.seen = new Set(Object.values(this.files).map((r) => r.id))
    this.inflight = new Set()
    this.stopped = false
    this.syncing = false
    this.again = false
    this.debounce = null
    this.timer = null
    this.taken = new Set()
  }

  persist() { this.config.saveState(this.stateFile, { files: this.files }) }

  async start() {
    await fs.promises.mkdir(this.abs, { recursive: true })
    this.log(this.t('recvStart', { room: this.roomName || this.roomId, dir: this.abs }))
    this.session.onMessage((m) => {
      if (m && typeof m === 'object' && m.roomId === this.roomId && (m.type === 'file-uploaded' || m.type === 'files-cleared')) this.kick()
    })
    this.session.onReady(() => this.sync())
    await this.sync()
    this.timer = setInterval(() => { void this.sync() }, RESYNC_MS)
    this.timer.unref?.()
  }

  stop() {
    this.stopped = true
    clearInterval(this.timer)
    clearTimeout(this.debounce)
    this.persist()
  }

  kick() {
    clearTimeout(this.debounce)
    this.debounce = setTimeout(() => { void this.sync() }, 500)
  }

  /** 목록을 훑어 새 파일·바뀐 파일을 받는다 (목록에서 사라진 파일은 건드리지 않는다) */
  async sync() {
    if (this.stopped) return
    if (this.syncing) { this.again = true; return }
    this.syncing = true
    try {
      const list = await this.api.listFiles(this.roomId)
      const todo = []
      const myFolder = this.myFolderId?.() || ''
      for (const f of list) {
        if (!f.locked || this.seen.has(f.name)) continue
        const folder = f.folder ? await resolveFolder(this.ctx.lock.encKey, f.folder) : undefined
        // 내 폴더가 올린 파일, 내 폴더가 이미 가진 내용은 받지 않는다 (sync 가 같은 파일을 다시 받지 않게)
        if (myFolder && folder?.id === myFolder) { this.seen.add(f.name); continue }
        if (f.h && this.hasLocalHash?.(f.h)) { this.seen.add(f.name); continue }
        todo.push({ id: f.name, size: f.size, h: f.h || null, folder })
      }
      await mapLimit(todo, RECEIVE_CONCURRENCY, (f) => this.run(f))
    } catch (e) {
      this.log(`list error: ${e?.message || e}`)
    } finally {
      this.syncing = false
      if (this.again) { this.again = false; await this.sync() }
    }
  }

  async run(f) {
    let lastError
    for (let i = 0; i < RECEIVE_MAX_TRY; i++) {
      if (this.stopped) return
      try {
        await this.receiveOne(f)
        return
      } catch (e) {
        lastError = e
        if (e?.status === 404) { this.seen.add(f.id); return } // 그 사이 지워진 파일
      }
    }
    this.log(this.t('recvFail', { path: f.id, msg: lastError?.message || String(lastError) }))
  }

  async receiveOne(f) {
    const entry = await prepareLocked({ api: this.api, ctx: this.ctx, id: f.id })
    const parts = Array.isArray(f.folder?.path) ? f.folder.path.map(sanitizeSegment) : []
    const safeName = sanitizeSegment(clampFileName(entry.name))
    const dir = path.join(this.abs, ...parts)
    await fs.promises.mkdir(dir, { recursive: true })
    const base = path.join(dir, safeName)
    const rel = [...parts, safeName].join('/')
    const key = f.folder ? `${f.folder.id}\0${rel}` : `id\0${f.id}`
    const prev = this.files[key]

    let overwrite = false
    let existingFp = null
    const st = await fs.promises.stat(base).catch(() => null)
    if (st) {
      if (prev && prev.rel === rel && prev.size === st.size && prev.mtimeMs === Math.floor(st.mtimeMs)) {
        overwrite = true // 내가 받아 둔 그대로인 파일: 새 버전으로 바꾼다
      } else if (st.size === entry.size) {
        // 같은 크기: 내용이 같으면 건너뛴다. 방 지문(h)이 있으면 내려받지 않고 비교한다
        const local = await DiskFile.open(base)
        const fp = await computeFingerprint(local)
        if (f.h && (await hmacFingerprint(this.ctx.hashKey, fp)) === f.h) return this.recordSame(f, key, rel, st)
        existingFp = fp
      }
    }
    const taken = this.taken
    let finalName = safeName
    if (st && !overwrite) {
      finalName = await freeName(dir, safeName, taken)
    }
    const finalPath = path.join(dir, finalName)
    taken.add(finalPath)
    const tmp = path.join(dir, `.${randomBytes(6).toString('hex')}.clipshare.part`)
    const fh = await fs.promises.open(tmp, 'w', 0o644)
    const fper = existingFp ? createFingerprinter() : null
    let written = 0
    try {
      await decryptToWriter({
        ...entry,
        write: async (chunk) => { if (fper) await fper.push(chunk); await fh.write(chunk); written += chunk.length }
      })
      await fh.close()
      if (fper && (await fper.digest()) === existingFp) {
        await fs.promises.rm(tmp, { force: true })
        return this.recordSame(f, key, rel, st)
      }
      await fs.promises.rename(tmp, finalPath)
    } catch (e) {
      try { await fh.close() } catch { /* ignore */ }
      await fs.promises.rm(tmp, { force: true })
      throw e
    } finally {
      taken.delete(finalPath)
    }
    const after = await fs.promises.stat(finalPath)
    // 번호 붙은 복사본은 내가 받은 "그 경로의 파일" 이 아니므로 기록의 rel 을 복사본 경로로 둔다
    const writtenRel = [...parts, finalName].join('/')
    this.files[key] = { id: f.id, rel: writtenRel, size: after.size, mtimeMs: Math.floor(after.mtimeMs), ...(f.h ? { h: f.h } : {}) }
    this.seen.add(f.id)
    this.persist()
    this.log(this.t('recvOk', { path: writtenRel }))
  }

  recordSame(f, key, rel, st) {
    this.files[key] = { id: f.id, rel, size: st.size, mtimeMs: Math.floor(st.mtimeMs), ...(f.h ? { h: f.h } : {}) }
    this.seen.add(f.id)
    this.persist()
    this.log(this.t('recvSame', { path: rel }))
  }
}
