// App.vue 에서 옮겨 온 "useDownloadFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref, watch, defineAsyncComponent } from 'vue'
import { useMultiDownload } from '../../composables/useMultiDownload'
import { prepareLockedEntry, lockedNameOf, openLockedFile } from '../../services/lockedDownloader.js'
import { isPrivateScope, privateRoomIdOfScope } from '../../composables/useShareScope'
import { isGroupRoomId } from '../../utils/groupRoom'
import { withVia } from '../../utils/folderMetrics'
import { trackEvent } from '../../utils/analytics'
import { reportError } from '../../utils/userErrors.js'
import { t } from '../../i18n/translate'

export function useDownloadFlow(ctx) {
  // ========================================
  // 파일 다운로드 핸들러
  // ========================================

  // ========================================
  // 한글·오피스 파일 수정 시트: 방 파일을 이 페이지 안에서 편집기 iframe 으로 수정하고 방에 다시 올린다 (수정을 누를 때까지 아무것도 불러오지 않는다)
  // ========================================
  const FileEditSheet = defineAsyncComponent(() => import('../../components/FileEditSheet.vue'))
  const editSheet = ref(null)

  function onSelectScope(scope) {
    if (scope !== ctx.shareScope.scope.value) trackEvent('room_switch', { to: editRoomKind(scope) })
    ctx.shareScope.setScope(scope)
  }

  // 수정 측정용 방 종류 (global | ip | private | group)
  function editRoomKind(scope) {
    if (isPrivateScope(scope)) return isGroupRoomId(privateRoomIdOfScope(scope)) ? 'group' : 'private'
    return scope === 'global' || scope === 'ip' ? scope : 'other'
  }

  // trigger: 'name'(파일 이름 클릭) | 'menu'(카드 메뉴의 수정)
  async function handleEditFile(file, trigger) {
    const { createEditRoomHooks } = await import('../../services/editRoom.js')
    editSheet.value = {
      file,
      // 공유 범위('prv:<roomId>')를 넘긴다. App 의 scopeForRoom 은 알림 대상(roomId 그대로)이라 그룹·1:1 방 저장이 실패했다
      scope: ctx.roomManager.scopeForRoom(file.roomId),
      nameHint: file.locked ? (ctx.lockState.nameFor(file.roomId, file.name) || '') : file.name,
      hooks: makeEditHooks(createEditRoomHooks),
      meta: { trigger: trigger === 'name' ? 'name' : 'menu', roomKind: editRoomKind(ctx.roomManager.scopeForRoom(file.roomId)) },
    }
  }

  function makeEditHooks(createEditRoomHooks) {
    return createEditRoomHooks({
      lockState: ctx.lockState,
      files: () => ctx.fileManager.files.value,
      upload: (f, scope, lock) => ctx.uploadFiles([f], scope, lock, { via: 'edit' }), // 수정 저장은 file_upload 에 via:'edit' 를 붙여 일반 업로드와 구분한다
      remove: async (f) => { await ctx.fileManager.deleteFile(f.roomId, f.name); ctx.publishFileDeleted(f) },
      isPrivate: (scope) => isPrivateScope(scope),
      shareText: (text, scope) => ctx.handleAddText(text, scope),
    })
  }

  async function handleDownloadFile(file) {
    const downloadId = crypto.randomUUID()
    ctx.notification.addUpload(downloadId, file.name)

    const result = await ctx.download.downloadFile(file)

    if (result.success) {
      ctx.notification.completeUpload(downloadId)
      setTimeout(() => {
        ctx.notification.removeUpload(downloadId)
      }, 1500)
      trackEvent('file_download', withVia({ file_count: 1 }, [file]))
      ctx.notification.showSuccess(t('file.downloadComplete'))
      ctx.nextTime.markSuccess('download', ctx.scopeForRoom(file.roomId))
    } else {
      reportError('download', result.error)
      ctx.notification.failUpload(downloadId, t('errors.downloadUser'))
      setTimeout(() => {
        ctx.notification.removeUpload(downloadId)
      }, 5000)
      ctx.notification.showError(t('errors.downloadUser'))
    }
  }

  // 여러 파일 받기: 작은 파일은 ZIP 하나로, 200MB 넘는 파일은 하나씩 (2건 이상이면 목록 시트)
  // 측정용: 지금 받는 묶음 (폴더 공유에서 온 파일인지 via 로 구분한다)
  let multiFiles = []
  const multiDownload = useMultiDownload({
    download: ctx.download,
    t,
    notification: ctx.notification,
    // 방 파일은 잠겨 있다: 이름은 이 기기에서 풀고, 각 파일은 받기 직전에 60초 주소·키를 받아 이 기기에서 푼다
    resolveNames: (files) => Promise.all(files.map(async (f) =>
      f.locked ? { ...f, zipName: await lockedNameOf({ roomId: f.roomId, id: f.name, lockState: ctx.lockState }) } : f
    )),
    getLockedEntry: (f) => prepareLockedEntry({ roomId: f.roomId, id: f.name, lockState: ctx.lockState }),
    downloadLockedFile: async (f) => {
      try {
        await openLockedFile({ roomId: f.roomId, id: f.name, lockState: ctx.lockState, download: true })
        return { success: true }
      } catch (error) {
        console.error('[App] 방 파일 받기 실패:', error?.code || error)
        return { success: false, error }
      }
    },
    onSuccess: (count, method) => {
      // GA4 주요 이벤트: ZIP은 다 받은 파일 수, 하나씩 받기는 브라우저에 넘긴 파일 수
      trackEvent('file_download', withVia({ file_count: count, method }, multiFiles))
      ctx.nextTime.markSuccess('download', ctx.shareScope.scope.value)
    },
  })

  // 여러 파일 받기 창이 열리면 이미 떠 있던 안내도 숨긴다 (창 버튼을 가리지 않게)
  watch(() => multiDownload.sheet.value, (sheet) => { if (sheet) ctx.nextTime.hide() })

  async function handleDownloadParallel(files) {
    if (!files || files.length === 0) return
    multiFiles = files
    await multiDownload.start(files)
  }

  async function handleCopySelectedToClipboard(files) {
    if (!files || files.length === 0) return

    if (files.length > 1) {
      ctx.notification.showInfo(t('notification.copyFirstOnly'))
    } else {
      ctx.notification.showInfo(t('notification.copyingToClipboard'))
    }

    const result = await ctx.download.copyFilesToClipboard(files)

    if (result.success) {
      if (result.totalCount > 1) {
        ctx.notification.showSuccess(
          t('notification.copiedWithCount', { name: files[0].name, total: result.totalCount })
        )
      } else {
        ctx.notification.showSuccess(t('file.copied'))
      }
    } else {
      ctx.notification.showError(t('file.copyFailed'))
    }
  }

  Object.assign(ctx, {
    FileEditSheet,
    editSheet,
    onSelectScope,
    handleEditFile,
    handleDownloadFile,
    multiDownload,
    handleDownloadParallel,
    handleCopySelectedToClipboard
  })
}
