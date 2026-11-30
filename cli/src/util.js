import { randomBytes } from 'node:crypto'

export class CliError extends Error {
  constructor(message, code = 'ERROR') { super(message); this.name = 'CliError'; this.code = code }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function formatSize(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let x = v / 1024
  let i = 0
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i++ }
  return `${x >= 100 ? x.toFixed(0) : x.toFixed(1)} ${units[i]}`
}

export function formatTime(iso, now = Date.now()) {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return ''
  const d = new Date(t)
  const p = (n) => String(n).padStart(2, '0')
  const sameDay = new Date(now).toDateString() === d.toDateString()
  return sameDay ? `${p(d.getHours())}:${p(d.getMinutes())}` : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
/** 폴더 ID: 서버 isValidFolderId 규칙(영숫자 _ - 12자)에 맞는 무작위 값 */
export function newFolderId() {
  return Array.from(randomBytes(12), (b) => ID_CHARS[b % 64]).join('')
}

/** 텍스트 ID: `${Date.now()}-${random}` (서버 isTextId 규칙) */
export function newTextId() {
  return `${Date.now()}-${randomBytes(6).toString('hex')}`
}

/** 동시에 최대 n개씩 실행. 결과는 입력 순서대로 {ok,value|error} */
export async function mapLimit(items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      try { out[i] = { ok: true, value: await fn(items[i], i) } } catch (error) { out[i] = { ok: false, error } }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, worker))
  return out
}

/** 한 줄 진행률 (TTY 일 때만). 다 끝나면 clear() */
export function makeProgress(stream = process.stderr, enabled = !!process.stderr.isTTY) {
  let last = ''
  return {
    set(text) {
      if (!enabled) return
      const line = text.length > 78 ? `${text.slice(0, 77)}…` : text
      if (line === last) return
      last = line
      stream.write(`\r\x1b[2K${line}`)
    },
    clear() {
      if (!enabled || !last) return
      stream.write('\r\x1b[2K')
      last = ''
    }
  }
}
