/**
 * 디스크 파일을 브라우저 File 처럼 다루는 얇은 어댑터 + 폴더 스캔.
 * 암호화·지문 코드(frontend 모듈)는 file.name / size / lastModified / slice(a,b).arrayBuffer() 만 쓴다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { isExcludedName, badSegment, FOLDER_MAX_FILES, FOLDER_MAX_DEPTH } from '../../frontend/src/utils/folderSource.js'

class DiskSlice {
  constructor(file, start, end) { this.file = file; this.start = start; this.size = Math.max(0, end - start) }
  async arrayBuffer() {
    const u = new Uint8Array(this.size)
    const fh = await fs.promises.open(this.file.path, 'r')
    try {
      let off = 0
      while (off < this.size) {
        const { bytesRead } = await fh.read(u, off, this.size - off, this.start + off)
        if (bytesRead === 0) throw Object.assign(new Error('FILE_CHANGED'), { code: 'FILE_CHANGED' })
        off += bytesRead
      }
    } finally { await fh.close() }
    return u.buffer
  }
}

export class DiskFile {
  /** @param {string} abs @param {fs.Stats} st @param {string} [name] */
  constructor(abs, st, name = path.basename(abs)) {
    this.path = abs
    this.name = name
    this.size = st.size
    this.lastModified = Math.floor(st.mtimeMs)
    this.type = ''
  }
  slice(start, end) { return new DiskSlice(this, start, Math.min(end ?? this.size, this.size)) }
  static async open(abs, name) { return new DiskFile(abs, await fs.promises.stat(abs), name) }
}

export { FOLDER_MAX_FILES }

/**
 * 폴더 재귀 스캔 (웹 scanDirectory 와 같은 규칙): 점으로 시작하는 이름·임시 파일 제외, 깊이 8, 빈 파일 제외,
 * 심볼릭 링크는 따라가지 않는다, 파일이 maxFiles 를 넘으면 거기서 멈추고 overLimit.
 */
export async function scanDir(dir, opts = {}) {
  const maxFiles = opts.maxFiles ?? FOLDER_MAX_FILES
  const abs = path.resolve(dir)
  const rootName = path.basename(abs)
  if (badSegment(rootName)) throw Object.assign(new Error('bad root name'), { code: 'BAD_ROOT' })
  const entries = []
  let excluded = 0
  let totalBytes = 0
  let overLimit = false

  async function walk(cur, pathParts) {
    let list
    try { list = await fs.promises.readdir(cur, { withFileTypes: true }) } catch (e) {
      if (cur === abs) throw e
      excluded++
      return
    }
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const d of list) {
      if (overLimit) return
      if (d.isSymbolicLink()) { excluded++; continue }
      if (d.isDirectory()) {
        if (isExcludedName(d.name) || badSegment(d.name) || pathParts.length + 1 > FOLDER_MAX_DEPTH) { excluded++; continue }
        await walk(path.join(cur, d.name), [...pathParts, d.name])
      } else if (d.isFile()) {
        if (isExcludedName(d.name)) { excluded++; continue }
        let st
        try { st = await fs.promises.stat(path.join(cur, d.name)) } catch { excluded++; continue }
        if (st.size === 0) { excluded++; continue }
        if (entries.length >= maxFiles) { overLimit = true; return }
        entries.push({
          relPath: [...pathParts.slice(1), d.name].join('/'),
          pathParts,
          file: new DiskFile(path.join(cur, d.name), st, d.name)
        })
        totalBytes += st.size
      }
    }
  }

  await walk(abs, [rootName])
  return { root: rootName, entries, excluded, overLimit, totalBytes }
}
