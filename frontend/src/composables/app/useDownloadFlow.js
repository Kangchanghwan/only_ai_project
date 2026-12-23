// App.vue 에서 옮겨 온 "useDownloadFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref, watch, defineAsyncComponent } from 'vue'
import { useMultiDownload } from '../items/useMultiDownload'
import { prepareLockedEntry, lockedNameOf, openLockedFile } from '../../services/lockedDownloader.js'
import { isPrivateScope, privateRoomIdOfScope } from '../room/useShareScope'
import { isGroupRoomId } from '../../utils/groupRoom'
import { withVia } from '../../utils/folderMetrics'
import { trackEvent } from '../../utils/analytics'
import { reportError } from '../../utils/userErrors.js'
import { t, currentLocale } from '../../i18n/translate'
import { isPhone } from '../../utils/isPhone'
import { convertKindOf, pdfNameFor } from '../../utils/convertPdf'

export function useDownloadFlow(ctx) {
  // ========================================
  // 파일 다운로드 핸들러
  // ========================================

  // ========================================
  // 한글·오피스 파일 수정 시트: 방 파일을 이 페이지 안에서 편집기 iframe 으로 수정하고 방에 다시 올린다 (수정을 누를 때까지 아무것도 불러오지 않는다)
  // ========================================
  const FileEditSheet = defineAsyncComponent(() => import('../../components/sheets/FileEditSheet.vue'))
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

  function makeEditHooks(createEditRoomHooks, uploadExtra = {}) {
    return createEditRoomHooks({
      lockState: ctx.lockState,
      files: () => ctx.fileManager.files.value,
      upload: (f, scope, lock, extra = {}) => ctx.uploadFiles([f], scope, lock, { via: 'edit', ...uploadExtra, ...extra }), // 수정 저장은 file_upload 에 via:'edit' 를 붙여 일반 업로드와 구분한다
      remove: async (f) => { await ctx.fileManager.deleteFile(f.roomId, f.name); ctx.publishFileDeleted(f) },
      isPrivate: (scope) => isPrivateScope(scope),
      shareText: (text, scope) => ctx.handleAddText(text, scope),
    })
  }

  // PDF로 변환: 숨은 편집기로 변환해 방에 새 파일로 올린다 (원본은 그대로, 수정본 저장과 같은 saveAs 경로). 한 번에 한 파일
  let converting = false
  async function handleConvertPdf(file) {
    if (converting) { ctx.notification.showInfo?.(t('file.convertBusy')); return }
    converting = true
    const id = crypto.randomUUID()
    const phone = isPhone()
    // 카드 하나에 "변환 중 → 올리는 중 N%" 두 단계를 보여 준다 (업로드 카드를 따로 만들지 않는다)
    ctx.notification.addUpload(id, file.locked ? (ctx.lockState.nameFor(file.roomId, file.name) || '') : file.name, { convert: true })
    try {
      const { createEditRoomHooks } = await import('../../services/editRoom.js')
      const { convertToPdf } = await import('../../services/convertClient.js')
      const hooks = makeEditHooks(createEditRoomHooks, {
        progressSink: (percent) => ctx.notification.updateUpload(id, percent, { convertDone: true }),
      })
      const got = await hooks.getBytes(file)
      const kind = convertKindOf(got.name)
      if (!kind) throw new Error('UNSUPPORTED')
      if (got.bytes.byteLength > hooks.maxBytes) throw new Error('TOO_LARGE')
      const out = await convertToPdf({
        name: got.name, bytes: got.bytes, kind, phone,
        locale: currentLocale(), theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
        timeouts: phone ? { ready: 90000, open: 90000, export: 90000 } : {},
      })
      const taken = ctx.fileManager.files.value.filter((f) => f.roomId === file.roomId).map((f) => (f.locked ? ctx.lockState.nameFor(f.roomId, f.name) : f.name) || '')
      const pdfName = pdfNameFor(got.name, taken)
      ctx.notification.updateUpload(id, 0, { convertDone: true })
      const r = await hooks.saveAs(file, new File([out.bytes], pdfName, { type: 'application/pdf' }), ctx.roomManager.scopeForRoom(file.roomId))
      if (!r || !r.ok) throw new Error(r && r.code === 'LOCK' ? 'LOCK' : 'UPLOAD')
      trackEvent('convert_pdf', { result: 'ok', room: editRoomKind(ctx.roomManager.scopeForRoom(file.roomId)) })
      ctx.notification.completeUpload(id)
      setTimeout(() => ctx.notification.removeUpload(id), 1500)
      ctx.notification.showSuccess(t('file.convertDone', { name: r.name || pdfName }))
    } catch (e) {
      const msg = phone && !['LOCK', 'UPLOAD', 'TOO_LARGE'].includes(e?.message) ? t('file.convertFailPhone') : t('file.convertFail')
      trackEvent('convert_pdf', { result: 'fail', code: String(e?.code || e?.message || 'FAILED').slice(0, 20) })
      ctx.notification.failUpload(id, msg)
      setTimeout(() => ctx.notification.removeUpload(id), 5000)
      ctx.notification.showError(msg)
    } finally {
      converting = false
    }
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
    handleConvertPdf,
    handleDownloadFile,
    multiDownload,
    handleDownloadParallel,
    handleCopySelectedToClipboard
  })
}
