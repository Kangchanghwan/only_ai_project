import { DEFAULT_SERVER } from './api.js'
import { UsageError } from './args.js'

export const DEFAULT_WEB = 'https://www.clipboardapp.org'

/** 서버 주소: --server → CLIPSHARE_SERVER → 기본값 */
export function resolveServer(flags, env) {
  const v = String(flags.server || env.CLIPSHARE_SERVER || DEFAULT_SERVER).trim()
  if (!/^https?:\/\/[^\s/]+/i.test(v)) throw new UsageError(`server: ${v}`)
  return v.replace(/\/+$/, '')
}
