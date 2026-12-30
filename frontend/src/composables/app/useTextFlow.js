// App.vue 에서 옮겨 온 "useTextFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref, nextTick } from 'vue'
import { textBytes, TEXT_QUEUE_MAX_BYTES, TEXT_QUEUE_SENDER_QUOTA } from '../items/useTextQueue'
import { isPrivateScope, scopeForPrivateRoom } from '../room/useShareScope'
import { isMeDevice } from '../../utils/devices'
import { isMyItem } from '../../utils/waitingItems'
import { isGroupRoomId } from '../../utils/groupRoom'
import { trackEvent } from '../../utils/analytics'
import { textMetaParams } from '../../utils/uploadMeta'
import { consumePendingSendLink } from '../../utils/sendLink'
import { mustWait, waitUntilSendable } from './sendGate'
import { t } from '../../i18n/translate'

/** 연결을 기다리는 동안 "보내는 중" 안내를 남겨 두는 시간 (연결되거나 실패하면 바로 바뀐다) */
const SENDING_NOTICE_MS = 60000

export function useTextFlow(ctx) {
  // ========================================
  // 텍스트 공유 핸들러
  // ========================================

  /** 같은 네트워크에 나 말고 아무도 없다고 확인됐는지 (같은 기기의 다른 탭은 나로 친다. 명단을 아직 모르면 false) */
  function aloneInIp() {
    const devices = ctx.socket.ipRoomDevices?.value
    if (!Array.isArray(devices) || devices.length === 0) return false
    return devices.every((d) => isMeDevice(d, ctx.socket.mySocketId?.value, ctx.socket.myIdentity?.value))
  }

  /**
   * 연결되기 전에 불러도 된다: "보내는 중"을 보이고 기다렸다가, 연결되면 누른 순간의 범위·잠금으로 보낸다.
   * @param {{lock?: object, retry?: (lock: object|null) => any}} [opts] lock: 처음 누른 순간의 잠금(다시 시도할 때 이어 쓴다),
   *   retry: 끝내 연결하지 못했을 때 '다시 시도'가 할 일 (기본: 같은 글을 같은 곳으로 다시 보낸다)
   *   quiet: 앱이 대신 보내는 글(사용자가 누른 전송이 아님): 전송 집계와 '공유됨' 안내를 하지 않는다
   * @returns {Promise<boolean>} 실제로 공유했으면 true (취소/빈 입력/실패는 false)
   */
  async function handleAddText(content, scopeOverride, opts = {}) {
    if (!content || !String(content).trim()) return false

    // scope 고정 (확인창 대기 중 scope 변경 방지)
    const targetScope = scopeOverride || ctx.shareScope.scope.value
    if (scopeOverride) {
      if (scopeOverride === 'global') ctx.publicGuard.markConfirmed()
    } else if (!(await ctx.publicGuard.ensure(targetScope))) {
      return false
    }

    // 보내기를 누른 순간의 잠금. 기다리는 사이 잠금이 꺼지거나 켜기에 실패해도 평문으로 보내지 않는다
    const lockAtPress = isPrivateScope(targetScope) ? null : (ctx.lockState.getLock(targetScope) || opts.lock || null)
    const lockWasBusy = !isPrivateScope(targetScope) && !!ctx.lockState.busy[targetScope]
    if (mustWait(ctx, targetScope)) {
      ctx.notification.showInfo(t('text.sendingWait'), SENDING_NOTICE_MS)
      if (!(await waitUntilSendable(ctx, targetScope))) {
        const lock = lockAtPress || (lockWasBusy ? ctx.lockState.getLock(targetScope) : null)
        if (lockWasBusy && !lock) ctx.notification.showError(t('lock.errors.setFailed'))
        else ctx.notification.showAction(t('errors.notSentYet'), t('notification.retry'), () => (opts.retry ? opts.retry(lock) : handleAddText(content, targetScope, { lock })))
        return false
      }
      ctx.notification.hideNotification()
    }

    const targetRoomId = ctx.roomManager.roomIdForScope(targetScope)
    if (!targetRoomId) return false

    // 1:1 방: 방 키로 암호화한 enc만 보낸다 (평문 content 없음)
    // 같은 네트워크·전체 공유: 그 범위 잠금이 켜져 있으면 잠금 키로 암호화해 보낸다 (서버가 범위별로 보관)
    const isPrv = isPrivateScope(targetScope)
    // 잠금을 막 켜서 키를 만드는 중이면 끝날 때까지 기다린다. 어떤 경우에도 잠금이 켜진 채 평문으로 보내지 않는다
    if (!isPrv && ctx.lockState.busy[targetScope] && !(await ctx.lockState.whenLockReady(targetScope))) {
      ctx.notification.showError(t('lock.errors.setFailed'))
      return false
    }
    const scopeLock = isPrv ? null : (ctx.lockState.getLock(targetScope) || lockAtPress)
    if (lockWasBusy && !scopeLock) {
      ctx.notification.showError(t('lock.errors.setFailed'))
      return false
    }
    let enc = null
    let sealed = null
    try {
      if (isPrv) enc = await ctx.privateRooms.encryptFor(targetRoomId, content.trim())
      else if (scopeLock) sealed = await ctx.textQueue.sealForScope(scopeLock, targetRoomId, content.trim())
    } catch (error) {
      console.warn('[App] 텍스트 암호화 실패:', error)
      ctx.notification.showError(isPrv ? t(isGroupRoomId(targetRoomId) ? 'group.noRoom' : 'pair.errors.noRoom') : t('lock.errors.setFailed'))
      return false
    }

    const newText = ctx.textShare.addText(content, targetRoomId)
    if (!newText) return false
    if (sealed) {
      newText.locked = true
      newText.salt = sealed.lock.salt
      // 보관 취소용 삭제 키 (이 기기 메모리에만)
      ctx.lockState.rememberDeleteKey(targetRoomId, newText.id, sealed.deleteKey)
    }

    // 내가 보낸 텍스트에는 내 이름표를 붙인다 ("나"로 표시)
    const self = ctx.socket.getSelfSender()
    if (self) newText.sender = self

    const base = { type: 'text-shared', textId: newText.id, timestamp: newText.timestamp, roomId: targetRoomId }
    const message = isPrv
      ? { ...base, enc }
      : sealed
        ? { ...base, locked: true, lock: sealed.lock, enc: sealed.enc }
        : { ...base, content: newText.content }
    const target = ctx.publishTargetForScope(targetScope)
    let res = { success: true }
    // 서버 답을 받기 전에는 재연결 정리에서 빼 둔다
    const pendingEntry = ctx.textShare.sharedTexts.value.find((x) => x.id === newText.id)
    if (pendingEntry) pendingEntry.sending = true
    try {
      if (typeof ctx.socket.publishWithAck === 'function') res = await ctx.socket.publishWithAck(message, target)
      else ctx.socket.publishMessage(message, target)
    } catch (error) {
      console.warn('[App] 텍스트 전송 실패:', error)
      ctx.textShare.removeText(newText.id)
      ctx.notification.showError(t('notification.connectFailed'))
      return false
    }
    if (pendingEntry) delete pendingEntry.sending
    if (res?.success === false) {
      // 속도 제한 등으로 서버가 받지 않았다: 아무에게도 가지 않았으므로 입력을 남긴다
      ctx.textShare.removeText(newText.id)
      ctx.notification.showError(res.code === 'RATE_LIMITED' ? t('text.rateLimited') : t('notification.connectFailed'))
      return false
    }

    if (opts.quiet) { /* 집계하지 않는다 */ }
    else if (isPrv) trackEvent('private_text', textMetaParams(content.trim(), false))
    else trackEvent('text_share', { scope: targetScope, locked: !!sealed, ...textMetaParams(content.trim(), !!sealed) })
    if (!opts.quiet) ctx.nextTime.markSuccess('text', isPrv ? 'prv' : targetScope)

    // 보관 결과: 크기 초과·서버 보관함 가득이면 지금 열린 기기에만 갔다고 알린다 (구버전 백엔드는 이유가 없어 크기로 판단)
    const tooLarge = res?.notStored === 'TOO_LARGE' ||
      (!res?.expiresAt && ctx.textQueue.supported.value !== false && textBytes(newText.content) > TEXT_QUEUE_MAX_BYTES)
    if (tooLarge || res?.notStored === 'FULL') {
      ctx.textQueue.markNotStored(newText.id, tooLarge ? 'TOO_LARGE' : 'FULL')
      ctx.notification.showInfo(tooLarge ? t('text.tooLargeToast') : t('text.notKeptFull'))
      return true
    }
    if (res?.expiresAt) {
      const entry = ctx.textShare.sharedTexts.value.find((x) => x.id === newText.id)
      if (entry && !entry.expiresAt) entry.expiresAt = res.expiresAt
      if (entry && res.untilRoomEmpty === true) entry.untilRoomEmpty = true
    }
    if (res?.evicted?.length) {
      // 보낸 쪽 몫을 넘어 내 가장 오래된 보관분이 밀려났다
      ctx.textQueue.markEvicted(res.evicted)
      ctx.notification.showInfo(t('text.quotaEvicted', { count: isPrv ? TEXT_QUEUE_SENDER_QUOTA * 2 : TEXT_QUEUE_SENDER_QUOTA }))
      return true
    }

    if (opts.quiet) return true
    // 같은 네트워크에 나뿐이면 아직 아무도 받지 않았다: "공유됨" 대신 기다린다고 알린다
    const alone = targetScope === 'ip' && aloneInIp()
    ctx.notification.showSuccess(t(alone ? 'inviteCard.waitingToast' : 'text.shared'))
    return true
  }

  /**
   * 내 QR·링크로 다른 네트워크 기기가 들어와 새 방이 열렸을 때: 같은 네트워크에서 혼자 먼저 보낸 글을 그 방에도 보낸다.
   * 다른 기기가 이미 같은 네트워크에 있으면(받은 사람이 있을 수 있으면) 보내지 않는다. 비밀번호로 잠근 글은 풀지 않고 그대로 둔다.
   * 파일은 옮기지 않고 어디 있는지만 알린다.
   */
  async function carryWaitingItems(roomId) {
    const ipRoomId = ctx.roomManager.roomIdForScope('ip')
    const me = ctx.socket.getSelfSender()?.identity
    if (!ipRoomId || !me || !aloneInIp()) return 0
    const mine = (list) => (list || []).filter((x) => x.roomId === ipRoomId && isMyItem(x, me))
    const texts = mine(ctx.textShare.sharedTexts.value)
      .filter((x) => !x.locked && !x.sending && x.content)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-TEXT_QUEUE_SENDER_QUOTA)
      .map((x) => x.content)
    const hasFiles = mine(ctx.fileManager.files?.value).length > 0
    let sent = 0
    for (const content of texts) {
      if (!(await handleAddText(content, scopeForPrivateRoom(roomId), { quiet: true }))) break
      sent++
    }
    if (sent) trackEvent('waiting_text_carried', { count: sent })
    if (hasFiles) ctx.notification.showInfo(t('inviteCard.filesStay', { room: t('shareScope.ip') }))
    return sent
  }

  /** 텍스트 탭의 직접 입력 공유. 결과를 done(ok)으로 돌려줘 성공 시에만 입력을 비운다 */
  /** #/send?t= 링크로 채운 텍스트 (RoomScreen → TextShareBox 입력란) */
  const prefillText = ref('')
  let prefillPending = false

  /** 입력란을 채운다(전송 안 함). 같은 텍스트가 다시 와도 감시자가 반응하도록 한 번 비웠다가 넣는다 */
  async function applySendLink(text) {
    if (!text || ctx.currentRoute.value.type !== 'home') return
    prefillText.value = ''
    await nextTick()
    prefillText.value = text
    prefillPending = true
    trackEvent('send_link_open', { chars: text.length })
  }

  /** 이미 열린 탭에서 #/send?t= 로 바뀐 경우 (index.html이 가로채 cs-send-link 이벤트를 보낸다) */
  function onSendLinkEvent() {
    applySendLink(consumePendingSendLink())
  }

  let inFlight = null // { content, dones }
  async function handleShareText({ content, done, scope, lock }) {
    // '다시 시도'와 보내기 버튼을 함께 눌러도 한 번만 보낸다
    if (inFlight?.content === content) { inFlight.dones.push(done); return }
    const mine = inFlight = { content, dones: [done] }
    const pressedScope = scope || ctx.shareScope.scope.value
    let ok = false
    try {
      ok = await handleAddText(content, scope, { lock, retry: (pressedLock) => handleShareText({ content, done, scope: pressedScope, lock: pressedLock }) })
      if (ok && prefillPending) {
        prefillPending = false
        trackEvent('send_link_share', { chars: content.length })
      }
    } finally {
      if (inFlight === mine) inFlight = null
      for (const fn of mine.dones) fn?.(ok)
    }
  }

  Object.assign(ctx, {
    carryWaitingItems,
    handleAddText,
    prefillText,
    applySendLink,
    onSendLinkEvent,
    handleShareText
  })
}
