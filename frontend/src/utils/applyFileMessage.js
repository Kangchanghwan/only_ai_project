/**
 * @file applyFileMessage.js
 * @description 소켓으로 받은 파일 관련 메시지를 로컬 파일 목록에 반영한다.
 *              메시지에 담긴 정보만으로 목록을 갱신하므로 업로드마다 전체 목록을
 *              다시 조회할 필요가 없다. 정보가 부족한(구버전) 메시지는 'reload'로
 *              알려 호출자가 전체 재조회로 폴백하게 한다.
 */

/**
 * @param {Object} message - 소켓 메시지
 * @param {{addFile: Function, removeFile: Function, clearRoomFiles: Function}} fileManager - useFileManager 인스턴스
 * @returns {'added'|'updated'|'removed'|'cleared'|'reload'|'ignored'}
 */
export function applyFileMessage(message, fileManager) {
  if (!message || typeof message !== 'object') return 'ignored'

  switch (message.type) {
    case 'file-uploaded': {
      // 배치: files[] 각 항목이 파일 하나(폴더 공유처럼 한꺼번에 많이 올릴 때). 항목의 값이 메시지 공통 값(roomId, sender, folder)보다 우선한다
      if (Array.isArray(message.files)) {
        const { files: list, ...common } = message
        const results = list.map((f) => applyFileMessage({ ...common, ...(f || {}) }, fileManager))
        if (results.includes('reload')) return 'reload'
        return results.includes('added') ? 'added' : 'updated'
      }
      const { fileName, url, roomId, size, created, sender, folder } = message
      const hPart = typeof message.h === 'string' && /^[0-9a-f]{64}$/.test(message.h) ? { h: message.h } : {}
      // 폴더 공유로 올라온 파일이면 폴더 정보를 보존한다(없으면 필드 자체를 붙이지 않는다)
      const folderPart = folder && typeof folder === 'object' ? { folder } : {}
      if (message.locked === true) {
        // 잠긴 파일: 공개 URL 없음, fileName은 서버 id, size는 평문 크기
        if (!fileName || !roomId || typeof size !== 'number' || !created) return 'reload'
        const added = fileManager.addFile({ name: fileName, locked: true, size, created, roomId, ...(sender ? { uploader: sender } : {}), ...hPart, ...folderPart })
        return added ? 'added' : 'updated'
      }
      if (!fileName || !url || !roomId || typeof size !== 'number' || !created) {
        return 'reload'
      }
      // sender는 서버가 붙인 보낸 사람 (구버전 백엔드는 없음)
      const added = fileManager.addFile({ name: fileName, url, size, created, roomId, ...(sender ? { uploader: sender } : {}), ...hPart, ...folderPart })
      return added ? 'added' : 'updated'
    }

    case 'file-deleted': {
      const { fileName, roomId } = message
      if (!fileName || !roomId) return 'ignored'
      return fileManager.removeFile(roomId, fileName) ? 'removed' : 'ignored'
    }

    case 'folder-status': {
      const { folderId, status } = message
      if (!folderId || (status !== 'live' && status !== 'offline')) return 'ignored'
      return fileManager.setFolderStatus?.(folderId, status) ? 'updated' : 'ignored'
    }

    case 'files-cleared': {
      if (!message.roomId) return 'ignored'
      fileManager.clearRoomFiles(message.roomId)
      return 'cleared'
    }

    default:
      return 'ignored'
  }
}
