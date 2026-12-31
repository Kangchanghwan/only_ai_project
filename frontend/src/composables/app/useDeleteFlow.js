// App.vue 에서 옮겨 온 "useDeleteFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { deleteConfirmNames } from '../../utils/deleteConfirmNames'
import { onUnmounted, ref } from 'vue'
import { trackEvent } from '../../utils/analytics'
import { reportError } from '../../utils/userErrors.js'
import { t } from '../../i18n/translate'
import { forgetLeftDeletes, leftDeletes, rememberLeftDeletes } from '../../utils/leftDeletes.js'

export function useDeleteFlow(ctx) {
  // ── 글 삭제 되돌리기: 내 화면에서는 바로 숨기고, 5초 안에 실행 취소하지 않으면 서버·다른 기기에서도 지운다 ──
  const UNDO_MS = 5000
  const undoToast = ref(null)
  let pendingDelete = null
  /** 지난번에 지우다 창을 닫은 글: 마저 지울 때까지 화면에 다시 보이지 않게 한다 */
  let resuming = leftDeletes().map((x) => x.id)
  const syncHidden = () => ctx.itemsStore.setHiddenTextIds([...resuming, ...(pendingDelete?.targets || []).map((x) => x.id)])
  if (resuming.length > 0) syncHidden()

  function endPendingDelete(p) {
    clearTimeout(p.timer)
    pendingDelete = null
    undoToast.value = null
    syncHidden()
  }

  /** 대기 중인 삭제를 즉시 실제로 실행한다 */
  function commitPendingDelete() {
    const p = pendingDelete
    if (!p) return
    endPendingDelete(p)
    Promise.resolve(p.commit()).catch((error) => console.warn('[App] 텍스트 삭제 실패:', error))
  }

  /** 실행 취소: 숨긴 글을 그대로(원래 자리·순서) 다시 보이고, 서버에는 아무 요청도 보내지 않는다 */
  function undoPendingDelete() {
    if (pendingDelete) endPendingDelete(pendingDelete)
  }

  /** targets: 지울 글 [{id, roomId}] */
  function startPendingDelete(targets, message, commit) {
    commitPendingDelete()
    const p = { targets, commit, timer: null }
    p.timer = setTimeout(() => { if (pendingDelete === p) commitPendingDelete() }, UNDO_MS)
    pendingDelete = p
    syncHidden()
    undoToast.value = { message, label: t('notification.undo') }
  }

  /**
   * 대기 중에 창을 닫거나 새로고침하면 그 자리에서 지운다. 화면에서 이미 사라진 글이 다른 기기에 계속 남지 않게 한다.
   * 닫히는 창의 소켓으로는 알림이 나가지 않아, 다른 기기에 알리는 일도 서버에 맡긴다(leaving).
   * 요청이 닿지 못했을 때를 위해 적어 둔다(resumeLeftDeletes).
   */
  function deleteOnLeave() {
    const p = pendingDelete
    if (!p) return
    rememberLeftDeletes(p.targets)
    const byRoom = new Map()
    for (const x of p.targets) byRoom.set(x.roomId, [...(byRoom.get(x.roomId) || []), x.id])
    for (const [roomId, textIds] of byRoom) {
      ctx.textQueue.removeFromServer(roomId, { textIds, leaving: true })
      // 뒤로 가기로 이 화면이 되살아나도 지운 글은 없어야 한다
      for (const id of textIds) ctx.textShare.removeText(id)
    }
    endPendingDelete(p)
  }

  /** 지난번에 지우다 창을 닫은 글이 서버에 남아 있으면 마저 지운다. 방의 글 목록을 받을 때마다 불린다 */
  async function resumeLeftDeletes(listedRoomId) {
    const mine = leftDeletes().filter((x) => x.roomId === listedRoomId)
    if (mine.length === 0) return
    for (const { id, roomId } of mine) {
      try {
        if (!ctx.textShare.sharedTexts.value.some((x) => x.id === id)) continue
        const res = await ctx.textQueue.removeFromServer(roomId, { textIds: [id] })
        if (res === null) return // 요청이 닿지 않았다. 기록을 남겨 두고 다음에 다시 한다
        if (res.forbidden?.includes(id)) continue
        ctx.textShare.removeText(id)
        ctx.socket.publishMessage({ type: 'text-removed', textId: id, roomId }, ctx.publishTargetForRoom(roomId))
      } catch (error) {
        console.warn('[App] 지난번 글 삭제 마저 하기 실패:', error?.message || error)
      }
    }
    const done = mine.map((x) => x.id)
    forgetLeftDeletes(done)
    resuming = resuming.filter((id) => !done.includes(id))
    syncHidden()
  }

  ctx.textQueue?.onListed?.(resumeLeftDeletes)

  const onPageHide = () => deleteOnLeave()
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide)

  onUnmounted(() => {
    window.removeEventListener('pagehide', onPageHide)
    if (pendingDelete) { clearTimeout(pendingDelete.timer); pendingDelete = null }
  })

  async function commitRemoveText(textId, roomId) {
    // 보관 중이면 서버 대기열에서도 지운다. 지울 증명이 없으면(남이 잠근 텍스트) 이 기기 목록에서만 뺀다
    const res = await ctx.textQueue.removeFromServer(roomId, { textIds: [textId] })
    const removed = ctx.textShare.removeText(textId)
    if (!removed || res?.forbidden?.includes(textId)) return
    ctx.socket.publishMessage({ type: 'text-removed', textId, roomId: removed.roomId }, ctx.publishTargetForRoom(removed.roomId))
  }

  /** 여러 글을 한 번의 실행 취소 대상으로 묶어 지운다 */
  function removeTexts(textIds, message) {
    const targets = textIds.map((id) => ctx.textShare.sharedTexts.value.find((x) => x.id === id)).filter(Boolean)
      .map((x) => ({ id: x.id, roomId: x.roomId }))
    if (targets.length === 0) return 0
    startPendingDelete(targets, message, async () => {
      for (const x of targets) {
        try {
          await commitRemoveText(x.id, x.roomId)
        } catch (error) {
          console.warn('[App] 텍스트 삭제 실패:', error)
        }
      }
    })
    return targets.length
  }

  async function handleRemoveText(textId) {
    if (ctx.roomManager.roomIds.value.length === 0) return
    removeTexts([textId], t('notification.textRemoved'))
  }

  /** 보관 취소: 서버에서 지우고 다른 기기 목록에서도 사라지게 한다 */
  async function handleCancelQueuedText(textId) {
    const target = ctx.textShare.sharedTexts.value.find((x) => x.id === textId)
    if (!target) return
    const res = await ctx.textQueue.removeFromServer(target.roomId, { textIds: [textId] })
    if (!res?.deleted?.includes(textId)) {
      ctx.notification.showError(t('text.cancelFailed'))
      return
    }
    ctx.textShare.removeText(textId)
    try {
      ctx.socket.publishMessage({ type: 'text-removed', textId, roomId: target.roomId }, ctx.publishTargetForRoom(target.roomId))
    } catch (error) {
      console.warn('[App] 보관 취소 알림 전송 실패 (서버에서는 삭제됨):', error)
    }
    trackEvent('text_queue_cancel')
    ctx.notification.showInfo(t('text.keepCancelled'))
  }

  /** 보관되지 않은(너무 큰) 텍스트를 .txt 파일로 올린다. 파일은 하루 보관된다 */
  async function handleSendTextAsFile(textId) {
    const target = ctx.textShare.sharedTexts.value.find((x) => x.id === textId)
    if (!target || typeof target.content !== 'string') return
    const d = new Date(target.timestamp || Date.now())
    const pad = (n) => String(n).padStart(2, '0')
    const name = `text-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.txt`
    trackEvent('text_as_file')
    await ctx.uploadFiles([new File([target.content], name, { type: 'text/plain' })])
  }

  /** 잠긴 텍스트를 비밀번호로 푼다. 결과는 done({ok, code?, remaining?})으로 카드에 돌려준다 */
  async function handleUnlockText({ id, password, done }) {
    try {
      await ctx.textQueue.unlockWithPassword(id, password)
      trackEvent('text_unlock')
      done?.({ ok: true })
    } catch (error) {
      done?.({ ok: false, code: error?.code, remaining: error?.remaining })
    }
  }

  async function handleClearAllTexts() {
    if (ctx.roomManager.roomIds.value.length === 0) return

    const targetScope = ctx.publishTargetForScope(ctx.shareScope.scope.value)
    const targetRoomId = ctx.activeRoomId.value
    if (!targetRoomId) return

    const targets = ctx.textShare.sharedTexts.value.filter((x) => x.roomId === targetRoomId).map(({ id, roomId }) => ({ id, roomId }))
    startPendingDelete(targets, t('notification.textsCleared'), async () => {
      // 서버 대기열도 함께 지운다 (1:1 방은 모두, 공개 범위는 지울 증명이 있는 잠긴 텍스트만)
      await ctx.textQueue.removeFromServer(targetRoomId, { all: true })
      ctx.textShare.clearTextsForRoom(targetRoomId)
      ctx.socket.publishMessage({ type: 'texts-cleared', roomId: targetRoomId }, targetScope)
    })
  }

  async function handleCopyText(textId) {
    const result = await ctx.textShare.copyTextToClipboard(textId)
    if (result.success) {
      ctx.notification.showSuccess(t('file.copied'))
      ctx.nextTime.markSuccess('copy', ctx.shareScope.scope.value)
    } else {
      ctx.notification.showError(t('file.copyFailed'))
    }
  }


  async function handlePasteContent() {
    try {
      const clipboardItems = await navigator.clipboard.read()

      for (const item of clipboardItems) {
        const imageType = item.types.find(type => type.startsWith('image/'))
        if (imageType) {
          const blob = await item.getType(imageType)
          const file = new File([blob], `clipboard-image-${Date.now()}.png`, { type: imageType })
          await ctx.uploadFiles([file])
          return
        }

        if (item.types.includes('text/plain')) {
          const blob = await item.getType('text/plain')
          const text = await blob.text()
          if (text && text.trim()) {
            await ctx.handleAddText(text.trim())
          }
          return
        }
      }

      ctx.notification.showInfo(t('clipboard.empty'))
    } catch (error) {
      try {
        const text = await navigator.clipboard.readText()
        if (text && text.trim()) {
          await ctx.handleAddText(text.trim())
        } else {
          ctx.notification.showInfo(t('clipboard.empty'))
        }
      } catch (textError) {
        console.error('[App] 클립보드 읽기 실패:', textError)
        ctx.notification.showError(t('clipboard.permissionDenied'))
      }
    }
  }

  async function handleDeleteFile(file) {
    if (!file?.roomId) return

    try {
      await ctx.fileManager.deleteFile(file.roomId, file.name)
      ctx.publishFileDeleted(file)
      const shownName = file.locked ? (ctx.lockState.nameFor(file.roomId, file.name) || t('lock.lockedFile')) : file.name
      ctx.notification.showSuccess(t('notification.deleted', { name: shownName }))
    } catch (error) {
      // 잠긴 파일(비밀번호를 아는 사람만 삭제)·시도 초과는 이미 할 일을 알려 주는 문구라 그대로
      const known = error?.code === 'LOCKED_OUT' || error?.status === 403
      if (!known) reportError('delete', error)
      ctx.notification.showError(known ? error.message : t('errors.deleteUser'))
    }
  }

  // 좁은 화면(모바일 셸)에서는 window.confirm 대신 앱 확인 시트, 그 밖에는 기존 window.confirm
  const confirmSheet = ref(null)
  let confirmResolve = null
  function askConfirm(kind, count, legacyText, names = [], extra = {}) {
    return new Promise((resolve) => {
      confirmResolve?.(false)
      confirmResolve = resolve
      confirmSheet.value = {
        title: t(kind === 'clear' ? 'mobile.confirmClearTitle' : extra.sel === 'texts' ? 'mobile.confirmDeleteTitleTexts' : extra.sel === 'items' ? 'mobile.confirmDeleteTitleItems' : 'mobile.confirmDeleteTitle'),
        body: extra.body ? extra.body : kind === 'delete' && names.length > 0 && names.length <= 3 ? t('mobile.confirmDeleteBodyNames', { names: names.join(', '), n: count }) : t(kind === 'clear' ? 'mobile.confirmClearBody' : extra.sel === 'texts' ? 'mobile.confirmDeleteBodyTexts' : extra.sel === 'items' ? 'mobile.confirmDeleteBodyItems' : 'mobile.confirmDeleteBody', { n: count }),
        ok: t(kind === 'clear' ? 'mobile.confirmClearOk' : 'mobile.confirmDeleteOk'),
        cancel: t('mobile.confirmCancel'),
        choices: extra.choices || null
      }
    })
  }
  function answerConfirm(ok, choice) {
    confirmSheet.value = null
    const r = confirmResolve
    confirmResolve = null
    r?.(ok ? (choice || true) : false)
  }

  async function handleDeleteSelected(files, textIds = []) {
    files = files || []
    textIds = Array.isArray(textIds) ? textIds : []
    if (files.length === 0 && textIds.length === 0) return
    const total = files.length + textIds.length

    // 실제 이름을 모르는 파일(아직 풀지 않은 잠긴 파일)은 해시 대신 "잠긴 파일"로 부른다
    const { known, unknown } = deleteConfirmNames(files, ctx.lockState.nameFor)
    let body
    if (unknown > 0 && files.length <= 3) {
      const list = [...known, t('mobile.lockedFilesCount', { n: unknown })].join(', ')
      body = t('mobile.confirmDeleteBodyList', { list })
    }
    if (!(await askConfirm('delete', total, t('notification.confirmDeleteSelected', { count: total }), textIds.length === 0 && known.length === files.length ? known : [], { body: textIds.length ? undefined : body, sel: files.length && textIds.length ? 'items' : textIds.length ? 'texts' : 'files' }))) return
    // 확인 창은 이미 닫혔다: 진행 중임을 알림으로 보여 준다
    ctx.notification.showInfo(t('mobile.deleting'))

    let successCount = 0
    let failCount = 0

    for (const file of files) {
      try {
        await ctx.fileManager.deleteFile(file.roomId, file.name)
        ctx.publishFileDeleted(file)
        successCount++
      } catch (error) {
        failCount++
        console.error(`[App] 파일 삭제 실패: ${file.name}`, error)
      }
    }

    // 고른 텍스트는 한 번에 묶어 되돌리기 알림 하나로 지운다. 아래 완료 알림은 이미 지운 파일만 센다
    if (textIds.length > 0 && ctx.roomManager.roomIds.value.length > 0) {
      removeTexts(textIds, textIds.length === 1 ? t('notification.textRemoved') : t('notification.textsCleared'))
    }

    if (successCount > 0) {
      ctx.notification.showSuccess(t('notification.deleteCountDone', { count: successCount }))
    }
    if (failCount > 0) {
      ctx.notification.showError(t('notification.deleteCountFailed', { count: failCount }))
    }
  }

  async function handleClearStorage() {
    const targetRoomId = ctx.activeRoomId.value
    if (!targetRoomId) return

    // 서버는 잠긴 파일을 남긴다: 공개 파일만 센다
    const inRoom = (ctx.fileManager.files.value || []).filter((f) => f.roomId === targetRoomId)
    const lockedCount = inRoom.filter((f) => f.locked).length
    const clearCount = inRoom.length - lockedCount
    const textCount = (ctx.textShare.sharedTexts.value || []).filter((x) => x.roomId === targetRoomId).length
    if (clearCount === 0 && lockedCount > 0 && textCount === 0) {
      ctx.notification.showInfo(t('mobile.clearNothing'))
      return
    }
    const clearBody = lockedCount > 0 ? t('mobile.confirmClearBodyLocked', { n: clearCount, m: lockedCount }) : undefined
    // 텍스트가 있으면 "파일만 / 텍스트까지" 를 고르게 한다 (기본은 파일만)
    const choices = textCount > 0 ? [
      { value: 'files', label: t('mobile.clearChoiceFiles') },
      { value: 'texts', label: t('mobile.clearChoiceTexts'), title: t('mobile.confirmClearTitleTexts'), body: t('mobile.confirmClearBodyTexts', { n: clearCount, m: textCount }) }
    ] : null
    const answer = await askConfirm('clear', clearCount, t('notification.confirmClearStorage'), [], { body: clearBody, choices })
    if (!answer) return
    const alsoTexts = answer === 'texts'
    if (alsoTexts) handleClearAllTexts()
    if (clearCount === 0) return

    try {
      const res = await ctx.fileManager.deleteAllFiles(targetRoomId)
      const deleted = typeof res?.deletedCount === 'number' ? res.deletedCount : clearCount
      try {
        ctx.socket.publishNotice({ type: 'files-cleared', roomId: targetRoomId }, ctx.scopeForRoom(targetRoomId))
      } catch (publishError) {
        console.warn('[App] 초기화 알림 전송 실패 (파일은 삭제됨):', publishError)
      }
      ctx.notification.showSuccess(lockedCount > 0 ? t('mobile.clearDoneLocked', { n: deleted, m: lockedCount }) : t('mobile.clearDone', { n: deleted }))
    } catch (error) {
      console.error('[App] 저장소 초기화 실패:', error)
      ctx.notification.showError(t('notification.clearFailed'))
    }
  }

  async function handleLoadMore() {
    try {
      await ctx.fileManager.loadMore({ limit: ctx.FILE_PAGE_SIZE })
      console.log('[App] 추가 파일 로드 완료')
    } catch (error) {
      console.error('[App] 추가 파일 로드 실패:', error)
      ctx.notification.showError(t('notification.loadMoreFailed'))
    }
  }

  Object.assign(ctx, {
    undoToast,
    undoPendingDelete,
    handleRemoveText,
    handleCancelQueuedText,
    handleSendTextAsFile,
    handleUnlockText,
    handleClearAllTexts,
    handleCopyText,
    handlePasteContent,
    handleDeleteFile,
    confirmSheet,
    answerConfirm,
    handleDeleteSelected,
    handleClearStorage,
    handleLoadMore
  })
}
