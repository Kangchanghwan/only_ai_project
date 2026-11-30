/**
 * @file folderIdb.js
 * @description 폴더 공유 매니페스트와 폴더 핸들을 IndexedDB 한 칸에 보관하는 작은 래퍼 (의존성 없음).
 *   저장 값: { folderId, roomId, root, entries: { relPath: {size, lastModified, fileName} }, handle }
 *   브라우저 한 곳에 공유 폴더는 하나뿐이라 키는 'current' 하나다.
 */
const DB_NAME = 'cs-folder-share'
const STORE = 'share'
const KEY = 'current'

function open(idb) {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function run(idb, mode, fn) {
  return open(idb).then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => { db.close(); resolve(req.result) }
    tx.onerror = () => { db.close(); reject(tx.error) }
    tx.onabort = () => { db.close(); reject(tx.error) }
  }))
}

export function createFolderIdb(idb = typeof indexedDB !== 'undefined' ? indexedDB : null) {
  const ok = !!idb
  return {
    async load() {
      if (!ok) return null
      try { return (await run(idb, 'readonly', (s) => s.get(KEY))) || null } catch { return null }
    },
    async save(record) {
      if (!ok) return false
      try { await run(idb, 'readwrite', (s) => s.put(record, KEY)); return true } catch { return false }
    },
    async clear() {
      if (!ok) return false
      try { await run(idb, 'readwrite', (s) => s.delete(KEY)); return true } catch { return false }
    }
  }
}
