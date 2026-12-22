// App.vue 에서 옮겨 온 "useTextFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref, nextTick } from 'vue'
import { textBytes, TEXT_QUEUE_MAX_BYTES, TEXT_QUEUE_SENDER_QUOTA } from '../items/useTextQueue'
import { isPrivateScope } from '../room/useShareScope'
import { isGroupRoomId } from '../../utils/groupRoom'
import { trackEvent } from '../../utils/analytics'
import { textMetaParams } from '../../utils/uploadMeta'
import { consumePendingSendLink } from '../../utils/sendLink'
import { t } from '../../i18n/translate'

export function useTextFlow(ctx) {
  // ========================================
  // 텍스트 공유 핸들러
  // ========================================

  /** @returns {Promise<boolean>} 실제로 공유했으면 true (취소/빈 입력/실패는 false) */
  async function handleAddText(content, scopeOverride) {
    if (ctx.roomManager.roomIds.value.length === 0) return false
    if (!content || !String(content).trim()) return false

    // scope 고정 (확인창 대기 중 scope 변경 방지)
    const targetScope = scopeOverride || ctx.shareScope.scope.value
    if (scopeOverride) {
      if (scopeOverride === 'global') ctx.publicGuard.markConfirmed()
    } else if (!(await ctx.publicGuard.ensure(targetScope))) {
      return false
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
    const scopeLock = isPrv ? null : ctx.lockState.getLock(targetScope)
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

    if (isPrv) trackEvent('private_text', textMetaParams(content.trim(), false))
    else trackEvent('text_share', { scope: targetScope, locked: !!sealed, ...textMetaParams(content.trim(), !!sealed) })
    ctx.nextTime.markSuccess('text', isPrv ? 'prv' : targetScope)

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

    ctx.notification.showSuccess(t('text.shared'))
    return true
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

  async function handleShareText({ content, done }) {
    let ok = false
    try {
      ok = await handleAddText(content)
      if (ok && prefillPending) {
        prefillPending = false
        trackEvent('send_link_share', { chars: content.length })
      }
    } finally {
      done?.(ok)
    }
  }

  Object.assign(ctx, {
    handleAddText,
    prefillText,
    applySendLink,
    onSendLinkEvent,
    handleShareText
  })
}
