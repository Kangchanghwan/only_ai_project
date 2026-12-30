// 내 QR·링크로 다른 네트워크 기기가 들어올 때, 같은 네트워크에 먼저 보낸 글 중 고른 것을 새 방에도 보낸다.
// 고르는 곳은 수락 창(PairRequestSheet)이다. 파일은 옮기지 않고 어디 있는지만 알린다 (2026-12-30 결정).
import { shallowRef, watch } from 'vue'
import { scopeForPrivateRoom } from '../room/useShareScope'
import { TEXT_QUEUE_SENDER_QUOTA } from '../items/useTextQueue'
import { isMyItem } from '../../utils/waitingItems'
import { trackEvent } from '../../utils/analytics'
import { t } from '../../i18n/translate'

const LABEL_MAX = 80

export function useCarryTexts(ctx) {
  /** 이 탭에서 보낸 글의 id. 공용 PC에서 앞사람이 남긴 글(같은 이름표)과 가른다 */
  const sentTextIds = new Set()
  const rememberSentText = (id) => { if (id) sentTextIds.add(id) }

  /** 수락 창에 보일 목록 [{ key: 글 id, name, old }]. old = 이 탭에서 보내지 않은 글 (미리 고르지 않는다) */
  const carryChoices = shallowRef([])
  /** 새 방으로 옮겨 가면 파일 목록이 바뀌므로 요청이 왔을 때 세어 둔다 */
  let hasFiles = false
  /** 고른 것: 상대 소켓 id → { ids, hasFiles } */
  const picked = new Map()

  /** 같은 네트워크에 내가 보낸 글. 남의 글·보낸 사람을 모르는 글·비밀번호로 잠근 글은 넣지 않는다 */
  function buildChoices() {
    hasFiles = false
    const roomId = ctx.roomManager.roomIdForScope('ip')
    const me = ctx.socket.getSelfSender()?.identity
    if (!roomId || !me) return []
    const mine = (x) => x.roomId === roomId && isMyItem(x, me)
    hasFiles = (ctx.fileManager.files?.value || []).some(mine)
    const list = (ctx.textShare.sharedTexts.value || [])
      .filter((x) => mine(x) && !x.locked && !x.sending && x.content)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-TEXT_QUEUE_SENDER_QUOTA)
      .map((x) => ({ key: x.id, name: x.content.trim().split('\n')[0].slice(0, LABEL_MAX), old: !sentTextIds.has(x.id) }))
    return [...list.filter((x) => !x.old), ...list.filter((x) => x.old)]
  }
  watch(() => ctx.incomingSession.value?.sessionId, () => {
    const s = ctx.incomingSession.value
    hasFiles = false
    carryChoices.value = s?.viaQr && !s.sameNetwork ? buildChoices() : []
  }, { immediate: true, flush: 'sync' })

  /** 수락 창의 대답. 수락이면 고른 것을 방이 열릴 때까지 들고 있는다 */
  function respondPair({ accept, block, same, mismatch, carry = [] }) {
    const peerId = ctx.incomingSession.value?.peer?.socketId
    if (peerId) picked.delete(peerId)
    if (accept && peerId) {
      const shown = carryChoices.value
      const ids = shown.map((x) => x.key).filter((k) => carry.includes(k))
      if (ids.length || hasFiles) picked.set(peerId, { ids, hasFiles })
      if (shown.length) trackEvent('carry_choice', { shown: shown.length, picked: ids.length })
    }
    return ctx.pairFlow.respond(accept, { block, same, mismatch })
  }

  /** 새 방이 열렸다: 고른 글을 보낸 순서대로 보낸다. 그 사이 지운 글은 보내지 않는다 */
  async function carryPicked(roomId, peer) {
    const pick = picked.get(peer?.socketId)
    if (!pick) return 0
    picked.delete(peer.socketId)
    const texts = ctx.textShare.sharedTexts.value.filter((x) => pick.ids.includes(x.id)).sort((a, b) => a.timestamp - b.timestamp)
    let sent = 0
    for (const content of texts.map((x) => x.content)) {
      if (!(await ctx.handleAddText(content, scopeForPrivateRoom(roomId), { quiet: true }))) break
      sent++
    }
    if (sent) trackEvent('waiting_text_carried', { count: sent })
    if (pick.hasFiles) ctx.notification.showInfo(t('inviteCard.filesStay', { room: t('shareScope.ip') }))
    return sent
  }

  Object.assign(ctx, { carryChoices, rememberSentText, respondPair, carryPicked })
}
