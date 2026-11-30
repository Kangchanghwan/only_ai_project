/**
 * 서버 REST 호출. 웹 r2Service 가 서버에 보내는 것과 같은 경로·본문을 쓴다.
 * 룸 토큰(X-Room-Token)은 frontend 의 roomTokenStore 를 그대로 쓰고, 401 이면 한 번 새로 받아 다시 시도한다.
 */
import { roomAuthHeaders, invalidateRoomToken } from '../../frontend/src/services/roomTokenStore.js'

export class ApiError extends Error {
  constructor(message, { code, status } = {}) { super(message); this.name = 'ApiError'; this.code = code; this.status = status }
}

export const DEFAULT_SERVER = 'https://api.clipboardapp.org'

/** @param {{server:string, getSocketId?:()=>string|undefined}} p */
export function makeApi({ server, getSocketId = () => undefined }) {
  const base = server.replace(/\/+$/, '')

  async function failFrom(res) {
    let body = {}
    try { body = (await res.json()) || {} } catch { /* 본문 없음 */ }
    return new ApiError(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`, { code: body.code, status: res.status })
  }

  /** 룸 토큰이 필요한 호출 */
  async function authed(roomId, url, init = {}) {
    const send = async () => {
      const auth = await roomAuthHeaders(roomId)
      return { res: await fetch(url, { ...init, headers: { ...(init.headers || {}), ...auth } }), had: Object.keys(auth).length > 0 }
    }
    const first = await send()
    if (first.res.status !== 401 || !first.had) return first.res
    invalidateRoomToken(roomId)
    return (await send()).res
  }

  const postJson = async (roomId, path, body) => {
    const res = await authed(roomId, `${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) throw await failFrom(res)
    return res.json()
  }
  const socketIdField = () => { const id = getSocketId(); return id ? { socketId: id } : {} }

  /** 잠금 멀티파트 어댑터 (lockedUploadCore 에 넘긴다) */
  const lockedMultipartApi = {
    create: (roomId, p) => postJson(roomId, '/api/r2/locked/multipart/create', { roomId, size: p.size, lock: p.lock, ...(p.folder ? { folder: p.folder } : {}), ...(p.h ? { h: p.h } : {}), ...socketIdField() }),
    sign: (roomId, p) => postJson(roomId, '/api/r2/locked/multipart/sign', { roomId, ...p }),
    parts: (roomId, p) => postJson(roomId, '/api/r2/locked/multipart/parts', { roomId, ...p }),
    complete: (roomId, p) => postJson(roomId, '/api/r2/locked/multipart/complete', { roomId, ...p }),
    abort: (roomId, p) => postJson(roomId, '/api/r2/locked/multipart/abort', { roomId, ...p })
  }

  /** 일반(같은 네트워크 방) 멀티파트 어댑터 */
  const multipartApi = {
    create: (roomId, p) => postJson(roomId, '/api/r2/multipart/create', { roomId, ...p, ...socketIdField() }),
    sign: (roomId, p) => postJson(roomId, '/api/r2/multipart/sign', { roomId, ...p }),
    parts: (roomId, p) => postJson(roomId, '/api/r2/multipart/parts', { roomId, ...p }),
    complete: (roomId, p) => postJson(roomId, '/api/r2/multipart/complete', { roomId, ...p }),
    abort: (roomId, p) => postJson(roomId, '/api/r2/multipart/abort', { roomId, ...p })
  }

  return {
    base,
    lockedMultipartApi,
    multipartApi,

    /** 방의 모든 파일 (여러 쪽을 합친다). 잠긴 파일은 첫 쪽에 함께 온다 */
    async listFiles(roomId) {
      const files = []
      let token
      do {
        const q = new URLSearchParams({ limit: '1000' })
        if (token) q.set('continuationToken', token)
        const res = await authed(roomId, `${base}/api/r2/files/${encodeURIComponent(roomId)}?${q}`)
        if (!res.ok) throw await failFrom(res)
        const body = await res.json()
        files.push(...(Array.isArray(body.files) ? body.files : []))
        token = body.nextToken
      } while (token)
      return files
    },

    /** 비밀번호(방 열쇠) 확인값으로 60초 받기 주소와 감싼 키를 받는다 */
    async lockedUnlock(roomId, id, verifier) {
      const res = await fetch(`${base}/api/r2/locked/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId, id, verifier }) })
      if (!res.ok) throw await failFrom(res)
      return res.json()
    },

    /** 잠긴 파일 삭제 (방 열쇠 확인값으로 증명) */
    async deleteLocked(roomId, id, verifier) {
      const res = await authed(roomId, `${base}/api/r2/locked/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId, id, verifier }) })
      if (!res.ok) throw await failFrom(res)
      return res.json().catch(() => ({}))
    },

    /** 같은 네트워크 방: 작은 파일 업로드 주소 */
    async presign(roomId, files) {
      const res = await authed(roomId, `${base}/api/r2/presigned-urls`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId, files, ...socketIdField() }) })
      if (!res.ok) throw await failFrom(res)
      return (await res.json()).files
    },

    async deletePublic(roomId, name) {
      const res = await authed(roomId, `${base}/api/r2/files/${encodeURIComponent(roomId)}/${encodeURIComponent(name)}`, { method: 'DELETE' })
      if (!res.ok) throw await failFrom(res)
    },

    async features() {
      try {
        const res = await fetch(`${base}/health`)
        const body = await res.json()
        return Array.isArray(body?.features) ? body.features : []
      } catch { return [] }
    }
  }
}
