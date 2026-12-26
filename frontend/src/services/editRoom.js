/**
 * 수정 시트가 방과 맞닿는 부분 (지연 로드): 방 파일의 평문 바이트, 방에 이미 있는 이름, 같은 방으로 올리기.
 * 평문은 이 브라우저 안에서만 다룬다 (잠긴 파일은 기존 복호화 경로로 브라우저에서 푼다).
 */
import { prepareLockedEntry, decryptInMemory } from './lockedDownloader.js'
import { r2Service } from './r2Service.js'
import { fetchOriginal } from '../utils/storeFallback.js'
import { storedNameOf } from '../utils/editTarget.js'
import { fromB64u } from '../utils/lockCrypto.js'
import { createBlobParts } from '../utils/blobParts.js'

/** 이번 접속에서 이미 푼 비밀번호 묶음(salt)으로 업로드용 잠금을 다시 만든다 (없으면 null) */
export async function lockFromKeyring(lockState, salt) {
  const entry = salt && lockState.keyFor(salt)
  if (!entry) return null
  const digest = await globalThis.crypto.subtle.digest('SHA-256', fromB64u(entry.verifier))
  const vh = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return { salt, encKey: entry.encKey, verifier: entry.verifier, vh }
}

/** 일부 학교·회사 망은 저장소 직접 주소를 막는다: 요청이 실패하면 공개 store 주소로 다시 받는다 (받기·복사와 같은 규칙) */
async function fetchForEdit(file) {
  let res
  try { res = await fetchOriginal(file, 'edit') } catch (e) { throw Object.assign(new Error('network', { cause: e }), { code: 'NETWORK' }) }
  if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { code: 'HTTP_' + res.status })
  return res
}

/** 방에 올리지 않은 이 기기의 파일을 수정 시트가 다루는 모양으로 감싼다 */
export const localEditFile = (blob) => ({ local: true, name: blob.name, size: blob.size, blob })

/**
 * 이 기기의 파일용 훅: 읽기는 메모리에서만 하고, 사용자가 "방에 올리기"를 눌렀을 때(share)만 올린다.
 * 잠금·공개 범위 확인은 일반 업로드와 같은 규칙을 따르도록 범위와 잠금을 지정하지 않고 넘긴다.
 * 올린 뒤에는 그 방 파일이 "지금 파일"이 되어 다음 저장부터 replace·saveAs 를 그대로 쓴다.
 */
export function createLocalEditHooks(room, { lockState, files, upload, shareText }) {
  const key = (f) => `${f.roomId}/${f.name}`
  const realName = (f) => (f.locked ? lockState.nameFor(f.roomId, f.name) : f.name)
  return {
    ...room,
    getBytes: async (file) => (file.local ? { name: file.name, bytes: await file.blob.arrayBuffer() } : room.getBytes(file)),
    getBlob: async (file, o) => (file.local ? { name: file.name, blob: file.blob } : room.getBlob(file, o)),
    async share(file) {
      const before = new Set(files().map(key))
      const sent = await upload(file)
      if (sent === null) return { ok: false, cancelled: true } // 전체 공유 확인창에서 취소
      if (!sent) return { ok: false }
      // 이름이 맞는 새 항목만 "지금 파일"로 삼는다. 그 사이 들어온 다른 사람 파일을 잡으면 다음 저장이 그 파일을 덮어쓴다
      const fresh = files().filter((f) => !before.has(key(f)))
      const want = storedNameOf(file.name)
      const dot = want.lastIndexOf('.')
      const next = fresh.find((f) => storedNameOf(realName(f) || '') === want)
        || fresh.find((f) => !f.locked && dot > 0 && f.name.startsWith(`${want.slice(0, dot)}_`) && f.name.endsWith(want.slice(dot)))
      return { ok: true, next: next || null }
    },
    async shareText(text) {
      const v = String(text ?? '').trim()
      if (!v) return false
      try { return !!(await shareText(v)) } catch { return false }
    },
  }
}

export function createEditRoomHooks({ lockState, files, upload, remove, shareText, isPrivate = () => false, lockedMeta = (roomId, id) => r2Service.lockedMeta(roomId, id) }) {
  const realName = (f) => (f.locked ? lockState.nameFor(f.roomId, f.name) : f.name)
  return {
    maxBytes: (import.meta.env.VITE_MAX_FILE_SIZE_MB || 5120) * 1024 * 1024,
    /**
     * 원본 자리에 덮어쓰기. 원본의 잠금 상태를 그대로 지킨다:
     *  - 잠기지 않은 원본은 잠그지 않고 같은 이름으로 올린다(서버 키가 같으면 그대로 덮임).
     *  - 잠긴 원본은 원본과 같은 비밀번호 묶음(이번 접속에서 풀어 둔 키)으로 다시 잠가 올린다. 범위 잠금이 꺼져 있어도 된다.
     *    1:1/그룹 방은 언제나 방 키로 잠긴다(App.uploadFiles).
     *  - 저장 키가 달라지면(잠긴 파일은 매번 새 id, doc→docx 처럼 확장자 변환) 올린 뒤 원본을 지운다.
     * 반환: { ok, next, removed } 또는 { ok:false, code:'LOCK' } (원본 키를 이번 접속에서 모름)
     */
    async replace(current, file, scope) {
      let lock = false
      if (isPrivate(scope)) lock = undefined
      else if (current.locked) {
        let meta = null
        try { meta = await lockedMeta(current.roomId, current.name) } catch { meta = null }
        lock = await lockFromKeyring(lockState, meta && meta.salt)
        if (!lock) return { ok: false, code: 'LOCK' }
      }
      const before = new Set(files().filter((f) => f.roomId === current.roomId).map((f) => f.name))
      const stored = storedNameOf(file.name)
      const sameKey = !current.locked && String(current.name).toLowerCase() === stored.toLowerCase()
      // 서버는 이름이 겹치면 번호를 붙인다. 원본 자리에 저장할 때만 원본과 똑같은 이름으로 덮어쓰라고 알린다
      const upFile = sameKey && file.name !== current.name ? new File([file], current.name, { type: file.type }) : file
      const ok = await upload(upFile, scope, lock, sameKey ? { overwrite: true } : {})
      if (!ok) return { ok: false }
      if (sameKey) return { ok: true, next: current, removed: true }
      const fresh = files().filter((f) => f.roomId === current.roomId && !before.has(f.name))
      const dot = stored.lastIndexOf('.')
      const added = fresh.find((f) => storedNameOf(realName(f) || '') === stored)
        || fresh.find((f) => !f.locked && dot > 0 && f.name.startsWith(`${stored.slice(0, dot)}_`) && f.name.endsWith(stored.slice(dot)))
      let removed = true
      try { await remove(current) } catch { removed = false }
      return { ok: true, next: added || { ...current, name: stored, locked: !!current.locked }, removed }
    },
    /**
     * 원본은 그대로 두고 새 파일로만 올린다 (사진·영상·사인). 잠금 규칙은 replace 와 같다.
     * current 가 없으면(사인) 현재 범위로 올린다: 범위 규칙(1:1/그룹은 방 키 잠금, 그 외 평문)을 따른다.
     * 반환: { ok } 또는 { ok:false, code:'LOCK' }
     */
    /**
     * 다른 이름으로 방에 새 파일로 저장 (한글·오피스). 원본은 그대로 두고 잠금 규칙은 replace 와 같다.
     * 같은 방에 같은 저장 이름이 있으면 덮어쓰지 않게 "이름_2.ext" 처럼 번호를 붙인다.
     * 반환: { ok, next, name } 또는 { ok:false, code:'LOCK' }
     */
    async saveAs(current, file, scope) {
      let lock = false
      if (isPrivate(scope)) lock = undefined
      else if (current.locked) {
        let meta = null
        try { meta = await lockedMeta(current.roomId, current.name) } catch { meta = null }
        lock = await lockFromKeyring(lockState, meta && meta.salt)
        if (!lock) return { ok: false, code: 'LOCK' }
      }
      const inRoom = files().filter((f) => f.roomId === current.roomId)
      const taken = new Set(inRoom.map((f) => storedNameOf(realName(f) || '').toLowerCase()))
      const want = storedNameOf(file.name)
      const dot = want.lastIndexOf('.')
      const base = dot > 0 ? want.slice(0, dot) : want
      const ext = dot > 0 ? want.slice(dot) : ''
      let finalName = want
      for (let n = 2; taken.has(finalName.toLowerCase()); n++) finalName = storedNameOf(`${base}_${n}${ext}`)
      const upFile = finalName === file.name ? file : new File([file], finalName, { type: file.type })
      const before = new Set(inRoom.map((f) => f.name))
      const ok = await upload(upFile, scope, lock)
      if (!ok) return { ok: false }
      const added = files().find((f) => f.roomId === current.roomId && !before.has(f.name) && storedNameOf(realName(f) || '') === finalName)
      return { ok: true, name: finalName, next: added || { ...current, name: finalName, locked: !!current.locked } }
    },
    async add(current, file, scope) {
      let lock = false
      if (isPrivate(scope)) lock = undefined
      else if (current && current.locked) {
        let meta = null
        try { meta = await lockedMeta(current.roomId, current.name) } catch { meta = null }
        lock = await lockFromKeyring(lockState, meta && meta.salt)
        if (!lock) return { ok: false, code: 'LOCK' }
      }
      const ok = await upload(file, scope, lock)
      return ok ? { ok: true } : { ok: false }
    },
    /** 텍스트를 방에 텍스트 항목으로 공유한다 (OCR 결과). 반환: boolean */
    async shareText(text, scope) {
      if (typeof shareText !== 'function') return false
      const t = String(text ?? '').trim()
      if (!t) return false
      try { return !!(await shareText(t, scope)) } catch { return false }
    },
    async getBytes(file) {
      if (file.locked) {
        const entry = await prepareLockedEntry({ roomId: file.roomId, id: file.name, lockState })
        const blob = await decryptInMemory(entry)
        return { name: entry.name, bytes: await blob.arrayBuffer() }
      }
      return { name: file.name, bytes: await (await fetchForEdit(file)).arrayBuffer() }
    },
    /** 영상처럼 큰 파일: 메모리에 펼치지 않고 Blob 으로 받는다. signal 이 끊기면 받기를 멈춘다 */
    async getBlob(file, { onProgress, signal } = {}) {
      const parts = createBlobParts()
      if (file.locked) {
        const entry = await prepareLockedEntry({ roomId: file.roomId, id: file.name, lockState })
        await decryptInMemory({ ...entry, onProgress, sink: (chunk) => { signal?.throwIfAborted(); parts.push(chunk) } })
        return { name: entry.name, blob: await parts.finish() }
      }
      const res = await fetchForEdit(file)
      const total = Number(res.headers.get('content-length')) || file.size || 0
      const reader = res.body.getReader()
      let loaded = 0
      try {
        for (;;) {
          signal?.throwIfAborted()
          const { done, value } = await reader.read()
          if (done) break
          parts.push(value)
          loaded += value.byteLength
          if (total) onProgress?.(Math.min(100, Math.floor((loaded / total) * 100)))
        }
      } catch (e) {
        reader.cancel().catch(() => {})
        throw e?.name === 'AbortError' ? e : Object.assign(new Error('network', { cause: e }), { code: 'NETWORK' })
      }
      return { name: file.name, blob: await parts.finish() }
    },
  }
}
