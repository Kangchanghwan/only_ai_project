import { sanitizeRoomName } from '../../utils/groupInvite.js'
import { isGroupRoomId } from '../../utils/groupRoom.js'

/**
 * 방 이름 바꾸기(방 전원 공유). 이름은 그 방의 방 키로 암호화한 뒤 서버를 거쳐 구성원에게 간다.
 * 서버는 암호문과 수정 시각만 보관한다(평문 없음). 복호화에 실패한 값은 조용히 무시한다.
 * @param {{
 *   privateRooms: ReturnType<typeof import('./usePrivateRooms.js').usePrivateRooms>,
 *   socket: { renameRoom?: (roomId: string, enc: object, at?: number) => Promise<{ok: boolean, at?: number}> }
 * }} deps
 */
export function useRoomNames({ privateRooms, socket }) {
  /** 내가 이름을 바꿨다: 로컬에 바로 반영하고 서버에 올린다. @returns {Promise<'ok'|'empty'|'failed'>} */
  async function renameRoom(roomId, rawName) {
    const name = sanitizeRoomName(rawName)
    if (!name) return 'empty'
    if (!isGroupRoomId(roomId) || !privateRooms.has(roomId)) return 'failed'
    try {
      const enc = await privateRooms.encryptFor(roomId, name)
      privateRooms.setName(roomId, name, 0, enc)
      const res = await socket.renameRoom?.(roomId, enc)
      if (!res?.ok) return 'failed'
      if (typeof res.at === 'number') privateRooms.setName(roomId, name, res.at, enc)
      return 'ok'
    } catch {
      return 'failed'
    }
  }

  /** 서버에서 받은 { enc, at }(방 입장 응답 또는 room-name 알림)를 반영한다. 복호화 실패·오래된 값은 무시 */
  async function applyRemote(roomId, remote) {
    const room = privateRooms.rooms.find((r) => r.roomId === roomId)
    if (!room || !isGroupRoomId(roomId) || !remote || typeof remote.at !== 'number') return false
    if (room.nameAt && remote.at <= room.nameAt) return false
    try {
      const name = sanitizeRoomName(await privateRooms.decryptFor(roomId, remote.enc))
      if (!name) return false
      return privateRooms.setName(roomId, name, remote.at, remote.enc)
    } catch {
      return false
    }
  }

  /**
   * 방에 들어온 직후(입장 응답의 방 항목): 서버에 이름이 있으면 받고,
   * 서버가 비어 있는데(서버 재시작 등) 내가 이 기기에 받아 둔 암호문이 있으면 다시 올려 준다.
   */
  async function syncEntry(entry) {
    if (!entry || !isGroupRoomId(entry.roomId)) return
    if (entry.name) {
      await applyRemote(entry.roomId, entry.name)
      return
    }
    const room = privateRooms.rooms.find((r) => r.roomId === entry.roomId)
    if (room?.nameEnc && room.nameAt) {
      try { await socket.renameRoom?.(entry.roomId, room.nameEnc, room.nameAt) } catch { /* 다음 기회에 */ }
    }
  }

  return { renameRoom, applyRemote, syncEntry }
}
