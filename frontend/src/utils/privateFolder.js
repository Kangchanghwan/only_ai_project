/**
 * @file privateFolder.js
 * @description 그룹·1:1 방의 폴더 공유 메타(경로·루트 이름)는 방 열쇠로 잠가 서버에 둔다.
 *   받는 쪽에서 풀어 평문 folder({id, path, root, status, owner})로 바꾼 뒤 목록에 넣는다.
 *   못 풀면 folder 를 떼고 낱개 파일로 보여 준다.
 */
import { encryptFolderMeta, decryptFolderMeta, FOLDER_META_MAX } from './lockCrypto.js'

/** 파일 하나의 경로 암호문. 서버 상한을 넘으면 null (그 파일은 낱개로 올린다) */
export async function makeFolderEp(encKey, path, root) {
  const ep = await encryptFolderMeta(encKey, { p: path, r: root })
  return ep.length <= FOLDER_META_MAX ? ep : null
}

/** 공유자 등록용 루트 이름 암호문 */
export async function makeFolderEr(encKey, root) {
  const er = await encryptFolderMeta(encKey, { r: root })
  return er.length <= FOLDER_META_MAX ? er : null
}

/**
 * 서버·소켓에서 온 folder 를 평문 folder 로. 평문(path)이면 그대로, 암호화(ep)면 풀어서, 못 풀면 undefined
 * @param {CryptoKey|null} encKey
 * @param {object} folder
 */
export async function resolveFolder(encKey, folder) {
  if (!folder || typeof folder !== 'object') return undefined
  if (folder.ep === undefined) return folder
  if (!encKey || typeof folder.id !== 'string') return undefined
  const meta = await decryptFolderMeta(encKey, folder.ep)
  const ok = meta && Array.isArray(meta.p) && meta.p.length > 0 && meta.p.every((x) => typeof x === 'string' && x) && typeof meta.r === 'string' && meta.r
  if (!ok) return undefined
  return { id: folder.id, path: meta.p, root: meta.r, status: folder.status === 'live' ? 'live' : 'offline', ...(folder.owner ? { owner: folder.owner } : {}) }
}

/** 파일 목록(항목에 folder.ep 가 있으면 풀거나 떼기). 암호화 folder 가 없으면 같은 배열을 돌려준다 */
export async function resolveFileFolders(files, getKey) {
  if (!Array.isArray(files) || !files.some((f) => f && f.folder && f.folder.ep !== undefined)) return files
  return Promise.all(files.map(async (f) => {
    if (!f || !f.folder || f.folder.ep === undefined) return f
    const { folder, ...rest } = f
    const plain = await resolveFolder(getKey(f.roomId), folder)
    return plain ? { ...rest, folder: plain } : rest
  }))
}

/** 소켓 file-uploaded 메시지(단건·files 배열)에 암호화 folder 가 있는지 */
export function hasEncFolder(message) {
  if (!message || typeof message !== 'object') return false
  const enc = (m) => !!m && typeof m === 'object' && !!m.folder && typeof m.folder === 'object' && m.folder.ep !== undefined
  return enc(message) || (Array.isArray(message.files) && message.files.some(enc))
}

/** 메시지의 암호화 folder 를 풀어(못 풀면 떼어) 평문 folder 메시지로 바꾼다 */
export async function resolveFolderMessage(message, getKey) {
  const key = getKey(message.roomId)
  const fix = async (m) => {
    if (!m || typeof m !== 'object' || !m.folder || m.folder.ep === undefined) return m
    const { folder, ...rest } = m
    const plain = await resolveFolder(key, folder)
    return plain ? { ...rest, folder: plain } : rest
  }
  const top = await fix(message)
  if (!Array.isArray(top.files)) return top
  return { ...top, files: await Promise.all(top.files.map(fix)) }
}
