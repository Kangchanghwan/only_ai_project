// App.vue 에서 옮겨 온 "useFolderFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { watch } from 'vue'
import { prepareLockedEntry, decryptToWriter } from '../../services/lockedDownloader.js'
import { privateRoomIdOfScope } from '../room/useShareScope'
import { isGroupRoomId } from '../../utils/groupRoom'
import { roomKindOfScope } from '../../utils/folderMetrics'
import { makeFolderEr } from '../../utils/privateFolder'
import { trackEvent } from '../../utils/analytics'
import { socketService } from '../../services/socketService'
import { r2Service } from '../../services/r2Service'
import { useFolderShare } from '../items/useFolderShare'
import { roomHashOf } from '../../utils/contentFingerprint'
import { useFolderStore } from '../../stores/folder'
import { useReceiveFolder } from '../items/useReceiveFolder'

export function useFolderFlow(ctx) {
  // ========================================
  // 폴더 공유 (실험 플래그 뒤): 엔진은 composables/useFolderShare.js, 여기서는 기존 업로드·삭제 함수만 이어 준다
  // ========================================
  // 그룹·1:1 방 파일 목록의 암호화된 폴더 경로를 방 열쇠로 풀 수 있게 한다
  ctx.fileManager.setFolderKeyResolver?.((rid) => ctx.privateRooms.lockFor(rid)?.encKey || null)
  // 측정용 방 종류 (그룹·1:1 방은 group | private)
  const folderRoomKind = (scope) => roomKindOfScope(scope, (sc) => isGroupRoomId(privateRoomIdOfScope(sc)))
  const folderShare = useFolderShare({
    roomKindOf: folderRoomKind,
    getScope: () => ctx.shareScope.getScope(),
    getIpRoomId: () => ctx.roomManager.roomIdForScope('ip'),
    getRoomId: (scope) => ctx.roomManager.roomIdForScope(scope),
    // 재연결 뒤에도 그 그룹·1:1 방에 들어 있는지 (나갔거나 지워졌으면 공유를 끝낸다)
    isJoined: (roomId) => {
      const r = ctx.privateRooms.rooms.find((x) => x.roomId === roomId)
      return !!r && r.status !== 'left'
    },
    upload: (files, opts) => ctx.uploadFiles(files, opts.scope || 'ip', undefined, { folder: opts.folder, onResult: opts.onResult, onHalted: opts.onHalted, onFailed: opts.onFailed, onCancelled: opts.onCancelled, onRetry: opts.onRetry }),
    // 내용 지문 (ip 방: 평문 지문, 그룹·1:1 방: 방 열쇠 HMAC). 올릴 때 같은 값을 재사용한다(파일별 메모)
    contentHash: (file, { scope, roomId }) => roomHashOf(file, ctx.contentHashCtx(scope, roomId)),
    // 방의 현재 파일 중 지문이 있는 것: Map<h, [{fileName, folderId|null}]>
    roomHashes: (roomId) => {
      const map = new Map()
      for (const f of ctx.fileManager.files.value) {
        if (f.roomId !== roomId || !f.h) continue
        const list = map.get(f.h) || []
        list.push({ fileName: f.name, folderId: f.folder?.id || null })
        map.set(f.h, list)
      }
      return map
    },
    deleteFile: async (roomId, name) => {
      await ctx.fileManager.deleteFile(roomId, name)
      ctx.publishFileDeleted({ name, roomId })
    },
    listServerNames: async (roomId) => {
      const names = new Set()
      let token
      do {
        const res = await r2Service.loadFiles(roomId, { limit: 1000, continuationToken: token })
        for (const f of res.files) names.add(f.name)
        token = res.nextToken
      } while (token)
      return names
    },
    // 그룹·1:1 방은 루트 이름을 방 열쇠로 잠가(er) 보낸다. 서버는 평문 이름을 받지 않는다
    encryptRoot: async ({ roomId, root }) => {
      const lock = ctx.privateRooms.lockFor(roomId)
      return lock?.encKey ? makeFolderEr(lock.encKey, root) : null
    },
    register: (p) => socketService.emitWithAck('folder-register', p),
    unregister: (p) => socketService.emitWithAck('folder-unregister', p),
    canStart: () => (ctx.shareScope.getScope() === 'ip' && ctx.lockState.getLock('ip') ? 'LOCK_ON' : null),
    getDailyRemaining: () => null, // 서버에 남은 한도를 묻는 API가 아직 없다
    track: trackEvent
  })
  useFolderStore().setFolderShare(folderShare) // 화면은 저장소(stores/folder.js)에서 읽는다
  // 받기 폴더: 이 방의 파일을 내 폴더에 같은 구조로 저장 (탭이 열려 있는 동안만)
  const receiveFolder = useReceiveFolder({
    roomKindOf: folderRoomKind,
    isMobile: ctx.isMobile,
    getScope: () => ctx.shareScope.scope.value,
    getRoomId: () => ctx.activeRoomId.value,
    getFiles: () => ctx.fileManager.files.value,
    pick: async () => {
      try { return await window.showDirectoryPicker({ mode: 'readwrite' }) } catch (e) {
        if (e?.name === 'AbortError') return null
        throw e
      }
    },
    fetchToWriter: async (url, write) => {
      const res = await fetch(url)
      if (!res.ok || !res.body) throw new Error('DOWNLOAD_FAILED')
      const reader = res.body.getReader()
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          await write(value)
        }
      } catch (e) {
        try { await reader.cancel() } catch { /* ignore */ }
        throw e
      }
    },
    prepareLocked: (f) => prepareLockedEntry({ roomId: f.roomId, id: f.name, lockState: ctx.lockState }),
    decryptToWriter: (entry, write) => decryptToWriter({ ...entry, write }),
    track: trackEvent
  })
  useFolderStore().setReceiveFolder(receiveFolder)
  // 같은 네트워크 방을 알게 되면 지난번 공유를 이어 간다 (플래그가 꺼져 있으면 아무 일도 없다)
  watch(() => ctx.roomManager.ipRoomId.value, (id) => { if (id) folderShare.restore() }, { immediate: true })

  Object.assign(ctx, {
    folderShare
  })
}
