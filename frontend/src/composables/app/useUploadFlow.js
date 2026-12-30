// App.vue 에서 옮겨 온 "useUploadFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { isPrivateScope } from '../room/useShareScope'
import { isEditableTarget } from '../../utils/editable'
import { isGroupRoomId } from '../../utils/groupRoom'
import { trackEvent } from '../../utils/analytics'
import { trackUploadFileInfo } from '../../utils/uploadMeta'
import { formatSizeMB } from '../../utils/fileUtils'
import { roomHashOf } from '../../utils/contentFingerprint'
import { openFileInNewTab } from '../../utils/openFile'
import { createUploadProgress } from '../../utils/uploadProgress'
import { mustWait, waitUntilSendable } from './sendGate'
import { t } from '../../i18n/translate'
import { onUnmounted } from 'vue'
import { useReceived } from '../items/useReceived'
import { keepScreenOnWhileUploading } from '../../services/wakeLock'

/** 카드 없이 진행률만 넘기는 진행 어댑터 (실패 안내는 호출한 쪽이 한다) */
function sinkProgress(sink) {
  const noop = () => {}
  return {
    queue: noop, start: noop, cancelled: noop, complete: noop,
    progress: (file, percent) => sink(percent),
    fail: (file, error) => console.error('[upload] 실패:', file?.name, error?.code || error?.name, error?.message),
  }
}

export function useUploadFlow(ctx) {
  const received = useReceived()
  onUnmounted(keepScreenOnWhileUploading(ctx.notification.uploads))

  // ========================================
  // 파일 및 클립보드 핸들러
  // ========================================

  async function handlePaste(event) {
    // textarea 등 입력 요소에 붙여넣을 때는 일반 입력으로 두고 자동 전송하지 않는다 (공유 버튼으로 전송)
    if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return

    const files = ctx.clipboard.extractFilesFromPaste(event)

    if (files.length > 0) {
      await uploadFiles(files)
    } else {
      const pastedText = event.clipboardData?.getData('text')
      if (pastedText && pastedText.trim()) {
        await ctx.handleAddText(pastedText.trim())
      }
    }
  }

  async function handleUploadFiles(files) {
    if (!files || files.length === 0) return

    await uploadFiles(files)
  }

  /** 내용 지문 문맥: global 은 보내지 않고, 비밀번호 잠금이 켜진 ip 방 파일은 평문 지문을 서버에 남기지 않는다 */
  function contentHashCtx(scope, roomId, lock = null) {
    if (scope === 'global') return { kind: 'global' }
    if (isPrivateScope(scope)) return { kind: 'prv', hashKey: ctx.privateRooms.lockFor(roomId)?.hashKey || null }
    return lock ? { kind: 'global' } : { kind: 'ip' }
  }

  /** 연결되기 전에 불러도 된다: 진행 카드를 먼저 보이고 기다렸다가, 연결되면 누른 순간의 범위·잠금으로 올린다 */
  async function uploadFiles(files, scopeOverride, lockOverride, extra = {}) {

    // scope를 지금 시점으로 고정한다. 확인창을 기다리는 동안 탭이 바뀌어도 이 전송은 고정된 scope의 룸으로만 간다.
    const targetScope = scopeOverride || ctx.shareScope.getScope()
    if (scopeOverride) {
      // 공유 시트에서 사용자가 범위를 직접 고른 경우가 곧 공개 범위 확인이다
      if (scopeOverride === 'global') ctx.publicGuard.markConfirmed()
    } else if (!(await ctx.publicGuard.ensure(targetScope))) {
      return false
    }

    // 진행 카드는 전송 대기열에 들어간 파일에 만든다 (거절/사전 실패 파일은 토스트만).
    // progressSink: PDF 변환처럼 호출한 쪽이 자기 카드에 업로드 진행률을 이어 그릴 때는 카드를 새로 만들지 않는다
    const progress = extra.progressSink ? sinkProgress(extra.progressSink) : createUploadProgress(ctx.notification)
    // 보내기를 누른 순간의 잠금. 기다리는 사이 잠금이 꺼지거나 켜기에 실패해도 평문으로 올리지 않는다
    const lockAtPress = !isPrivateScope(targetScope) && lockOverride === undefined ? ctx.lockState.getLock(targetScope) : null
    const lockWasBusy = !isPrivateScope(targetScope) && lockOverride === undefined && !!ctx.lockState.busy[targetScope]
    let waited = []
    const cancelled = new Set() // 기다리는 동안 취소한 파일
    if (mustWait(ctx, targetScope)) {
      extra.onAttempt?.()
      for (const file of files) {
        progress.queue(file, { cancel: () => { cancelled.add(file); progress.cancelled(file, { method: 'waiting' }); return true } })
      }
      ctx.notification.showInfo(t('text.sendingWait'), 60000)
      const ready = await waitUntilSendable(ctx, targetScope)
      ctx.notification.hideNotification()
      files = files.filter((f) => !cancelled.has(f))
      if (files.length === 0) return false
      if (!ready) {
        const pressedLock = lockOverride ?? lockAtPress ?? (lockWasBusy ? ctx.lockState.getLock(targetScope) : null) ?? undefined
        const again = (file) => (lockWasBusy && !pressedLock ? undefined : (dismiss) => uploadFiles([file], targetScope, pressedLock, { ...extra, onAttempt: dismiss }))
        for (const file of files) progress.fail(file, Object.assign(new Error('not connected'), { code: 'NOT_CONNECTED' }), again(file))
        return false
      }
      waited = files
    }
    /** 기다린 뒤 올리지 못하게 됐으면 먼저 만든 카드를 치운다 */
    const dropCards = () => { for (const file of waited) progress.discard?.(file) }

    const targetRoomId = ctx.roomManager.roomIdForScope(targetScope)

    if (!targetRoomId) {
      dropCards()
      ctx.notification.showError(t('notification.shareRoomNotFound'))
      return false
    }

    const maxRoomSizeMB = import.meta.env.VITE_MAX_ROOM_SIZE_MB || 10240
    const MAX_ROOM_SIZE = maxRoomSizeMB * 1024 * 1024
    const totalUploadSize = files.reduce((sum, f) => sum + f.size, 0)
    const currentRoomSize = ctx.fileManager.roomSize(targetRoomId)

    if (currentRoomSize + totalUploadSize > MAX_ROOM_SIZE) {
      dropCards()
      const currentSizeMB = (currentRoomSize / 1024 / 1024).toFixed(2)
      const uploadSizeMB = (totalUploadSize / 1024 / 1024).toFixed(2)
      ctx.notification.showError(
        t('notification.sizeLimitExceeded', { limit: formatSizeMB(maxRoomSizeMB), current: formatSizeMB(currentSizeMB), upload: formatSizeMB(uploadSizeMB) })
      )
      return false
    }

    // 배치 presign 1회 + 제한 병렬 업로드. 성공한 파일은 useFileManager가 목록에 바로 반영한다.
    // 이 범위에 비밀번호 잠금이 켜져 있으면 이 기기에서 잠근 뒤 올린다 (확인창에서 방금 켠 경우 포함)
    // 1:1 방은 항상 방 키로 잠금 업로드한다. 일반(공개) 업로드 경로는 절대 쓰지 않는다
    const isPrv = isPrivateScope(targetScope)
    if (!isPrv && lockOverride === undefined && ctx.lockState.busy[targetScope] && !(await ctx.lockState.whenLockReady(targetScope))) {
      dropCards()
      ctx.notification.showError(t('lock.errors.setFailed'))
      return false
    }
    // lockOverride: 수정 시트의 덮어쓰기 저장이 원본의 잠금 상태를 그대로 지키려고 넘긴다
    //   (잠긴 원본 → 원래 비밀번호 묶음으로 다시 잠금, 잠기지 않은 원본 → false 로 잠그지 않음). 1:1/그룹 방은 언제나 방 키.
    const lock = isPrv ? ctx.privateRooms.lockFor(targetRoomId) : (lockOverride !== undefined ? (lockOverride || null) : (ctx.lockState.getLock(targetScope) || lockAtPress))
    if (lockWasBusy && !lock) {
      dropCards()
      ctx.notification.showError(t('lock.errors.setFailed'))
      return false
    }
    if (isPrv && !lock) {
      dropCards()
      ctx.notification.showError(t(isGroupRoomId(targetRoomId) ? 'group.noRoom' : 'pair.errors.noRoom'))
      return false
    }
    // 폴더 공유 업로드: 잠금과 함께 쓰지 않고, 파일마다 알리지 않고 묶어서(배치) 알린다
    const folderMode = !!extra.folder
    // 비밀번호 잠금이 켜진 ip 방은 막고, 그룹·1:1 방은 방 열쇠로 잠금 업로드하며 허용한다
    if (folderMode && lock && !isPrv) { dropCards(); return false }
    const target = ctx.publishTargetForScope(targetScope)
    const uploadedForMeta = [] // 측정용: 이름·크기만 잠깐 들고 있다가 범주로만 바꿔 보낸다
    const folderBatch = [] // 폴더 공유: 올라간 파일 알림 묶음

    const hashCtx = contentHashCtx(targetScope, targetRoomId, isPrv ? null : lock)
    // 실패 카드의 '다시 시도': 같은 파일·같은 방·같은 잠금 조건으로만 다시 올린다. 비밀번호는 저장하지 않는다
    const wasLocked = !!lock
    const salt = lock?.salt
    const retryFor = (file) => (dismiss) => {
      const sameRoom = ctx.roomManager.roomIdForScope(targetScope) === targetRoomId && (!isPrv || !!ctx.privateRooms.lockFor(targetRoomId))
      if (!sameRoom) {
        ctx.notification.showError(t('notification.shareRoomNotFound'))
        return false
      }
      let nextLock = lockOverride
      if (!isPrv && wasLocked && lockOverride === undefined) {
        const current = ctx.lockState.getLock(targetScope)
        // 잠금이었던 업로드는 같은 잠금 키가 있을 때만 다시 올린다 (평문으로 올리지 않는다)
        if (!current || current.salt !== salt) {
          ctx.notification.showError(t('lock.errors.setFailed'))
          return false
        }
        nextLock = current
      }
      return uploadFiles([file], targetScope, nextLock, { ...extra, onAttempt: dismiss })
    }

    extra.onAttempt?.()
    const summary = await ctx.fileManager.uploadFiles(targetRoomId, files, {
      lock,
      ...(hashCtx.kind === 'global' ? {} : { hashOf: (file) => roomHashOf(file, hashCtx) }),
      ...(folderMode ? { folder: extra.folder } : {}),
      ...(extra.overwrite === true ? { overwrite: true } : {}),
      onQueue: (file, handle) => {
        progress.queue(file, handle)
        if (cancelled.has(file)) handle.cancel()
      },
      onStart: (file) => progress.start(file),
      onCancel: (file, info) => {
        if (folderMode) extra.onCancelled?.(file)
        progress.cancelled(file, info)
      },
      onProgress: (file, percent, extra) => progress.progress(file, percent, extra),
      onComplete: (file, result) => {
        received.clear(targetRoomId, result.fileName)
        try { uploadedForMeta.push({ name: file?.name, size: file?.size }) } catch { /* 측정 전용 */ }
        if (folderMode) {
          const f = extra.folder(file)
          const plainFolder = { id: f.id, path: f.path, root: f.root || f.path[0], status: 'live' }
          extra.onResult?.(file, result)
          const uploader = ctx.socket.getSelfSender()
          if (result.locked) {
            // 그룹·1:1 방: 원본이 바뀌거나 지워질 때 지울 수 있게 삭제 키·이름을 기억한다. 알림에는 url·평문 경로·원래 이름을 싣지 않는다
            ctx.lockState.rememberName(targetRoomId, result.fileName, result.originalName)
            ctx.lockState.rememberDeleteKey(targetRoomId, result.fileName, result.deleteKey)
            folderBatch.push({
              fileName: result.fileName,
              locked: true,
              size: result.size,
              created: result.created,
              ...(result.h ? { h: result.h } : {}),
              ...(result.ep ? { folder: { id: f.id, ep: result.ep, status: 'live' } } : {})
            })
            ctx.fileManager.addFile({ name: result.fileName, locked: true, size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}), ...(result.ep ? { folder: plainFolder } : {}) })
          } else {
            folderBatch.push({ fileName: result.fileName, url: result.url, size: result.size, created: result.created, ...(result.h ? { h: result.h } : {}), folder: plainFolder })
            ctx.fileManager.addFile({ name: result.fileName, url: result.url, size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}) })
          }
          progress.complete(file)
          return
        }
        // size/created를 함께 보내 수신 측이 목록을 재조회하지 않고 바로 추가할 수 있게 한다
        try {
          if (isPrv && !result.locked) return
          ctx.socket.publishNotice(result.locked
            ? {
                // 잠긴 파일: 공개 URL·원래 이름은 보내지 않는다
                type: 'file-uploaded',
                locked: true,
                fileName: result.fileName,
                size: result.size,
                created: result.created,
                ...(result.h ? { h: result.h } : {}),
                roomId: targetRoomId
              }
            : {
                type: 'file-uploaded',
                fileName: result.fileName,
                url: result.url,
                size: result.size,
                created: result.created,
                ...(result.h ? { h: result.h } : {}),
                roomId: targetRoomId
              }, target)
        } catch (error) {
          console.warn('[App] 업로드 알림 전송 실패 (파일은 업로드됨):', error)
        }

        // 내가 올린 파일에 내 이름표를 붙인다 (목록 재조회 없이도 "나"로 표시)
        if (result.locked) {
          ctx.lockState.rememberName(targetRoomId, result.fileName, result.originalName)
          ctx.lockState.rememberDeleteKey(targetRoomId, result.fileName, result.deleteKey)
        }
        const uploader = ctx.socket.getSelfSender()
        // 보낸 사람 표시를 못 만들어도 내 파일은 목록에 넣는다
        const own = { size: result.size, created: result.created, roomId: targetRoomId, ...(uploader ? { uploader } : {}), ...(result.h ? { h: result.h } : {}) }
        ctx.fileManager.addFile(result.locked ? { name: result.fileName, locked: true, ...own } : { name: result.fileName, url: result.url, ...own })

        progress.complete(file)
      },
      // 수정 저장은 수정 시트가 내용을 들고 있어 거기서 다시 누른다
      onError: (file, error) => {
        if (folderMode) {
          if (error?.code !== 'UPLOAD_HALTED') extra.onFailed?.(file, error)
          // 폴더 공유는 폴더 쪽만 다시 보낸다(같은 파일이 두 번 올라가지 않게). 버튼도 그쪽 재시도를 부른다
          if (error?.code === 'UPLOAD_HALTED') progress.discard?.(file)
          else progress.fail(file, error, extra.onRetry ? (dismiss) => { dismiss(); return extra.onRetry() } : undefined)
          return
        }
        progress.fail(file, error, extra.via === 'edit' ? undefined : retryFor(file))
      },
      onResume: () => ctx.notification.showInfo(t('notification.uploadResumed'))
    })

    if (folderMode) {
      if (summary.halted) extra.onHalted?.()
      // file-uploaded 한 통에 최대 50개. 받는 쪽 applyFileMessage 가 파일별 folder 를 보존한다
      for (let i = 0; i < folderBatch.length; i += 50) {
        try {
          ctx.socket.publishNotice({ type: 'file-uploaded', roomId: targetRoomId, files: folderBatch.slice(i, i + 50) }, target)
        } catch (error) {
          console.warn('[App] 폴더 업로드 알림 전송 실패 (파일은 업로드됨):', error)
        }
      }
      return summary.successCount > 0
    }

    if (summary.successCount > 0) {
      // GA4 주요 이벤트: 실제로 업로드에 성공한 파일 수만 집계한다
      const viaParam = extra.via === 'edit' ? { via: 'edit' } : {}
      if (isPrv) setTimeout(() => ctx.syncFileList(0), 1500)
      if (isPrv) trackEvent('private_upload', { file_count: summary.successCount, ...viaParam })
      else trackEvent('file_upload', { file_count: summary.successCount, scope: targetScope, ...viaParam })
      trackUploadFileInfo(uploadedForMeta, isPrv ? 'prv' : targetScope, trackEvent, viaParam)
      ctx.notification.showSuccess(t('notification.uploadComplete', { count: summary.successCount }))
      ctx.nextTime.markSuccess('upload', isPrv ? 'prv' : targetScope)
    }
    return summary.successCount > 0
  }

  /** 룸 ID에 해당하는 발행 대상 ('global' | 'ip' | 비공개 roomId) */
  function scopeForRoom(roomId) {
    return ctx.publishTargetForRoom(roomId)
  }

  /** 같은 룸의 다른 클라이언트가 목록을 재조회하지 않고 삭제를 반영하도록 알린다 */
  function publishFileDeleted(file) {
    try {
      ctx.socket.publishNotice({ type: 'file-deleted', fileName: file.name, roomId: file.roomId }, scopeForRoom(file.roomId))
    } catch (error) {
      console.warn('[App] 삭제 알림 전송 실패 (파일은 삭제됨):', error)
    }
  }

  async function handleCopyImage(file) {
    ctx.notification.showInfo(t('notification.copying'), 60000)
    const result = await ctx.clipboard.copyImage(file, { lockState: ctx.lockState })
    if (result.success) {
      ctx.notification.showSuccess(t('file.copied'))
    } else if (file.locked) {
      // 잠긴 파일은 새 탭으로 열 주소가 없다
      ctx.notification.showError(t('file.copyFailed'))
    } else {
      await openFileInNewTab(file)
      ctx.notification.showInfo(t('notification.openedNewTab'))
    }
  }

  Object.assign(ctx, {
    handlePaste,
    handleUploadFiles,
    contentHashCtx,
    uploadFiles,
    scopeForRoom,
    publishFileDeleted,
    handleCopyImage
  })
}
