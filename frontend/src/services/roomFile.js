import { fetchOriginal } from '../utils/storeFallback.js'
import { mimeOf } from '../utils/fileMime.js'
import { prepareLockedEntry, decryptInMemory } from './lockedDownloader.js'

/**
 * 방에 있는 파일을 이 기기 메모리로 읽어 File 로 돌려준다 (복사·공유·사진 저장).
 * 잠긴 파일은 이 기기에서 풀며, 원래 이름과 이름으로 짐작한 형식을 붙인다.
 */
export async function readRoomFile(file, { lockState = null, reason = 'read' } = {}) {
  if (file.locked) {
    const entry = await prepareLockedEntry({ roomId: file.roomId, id: file.name, lockState })
    const blob = await decryptInMemory(entry)
    return new File([blob], entry.name, { type: mimeOf(entry.name) })
  }
  const res = await fetchOriginal(file, reason)
  if (res.ok === false) throw new Error(`HTTP error! status: ${res.status}`)
  const blob = await res.blob()
  const type = mimeOf(file.name)
  return new File([blob], file.name || 'file', { type: type === 'application/octet-stream' ? blob.type : type })
}
