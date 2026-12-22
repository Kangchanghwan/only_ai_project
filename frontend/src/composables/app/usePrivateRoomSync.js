// App.vue 에서 옮겨 온 "usePrivateRoomSync" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { watch } from 'vue'
import { scopeForPrivateRoom } from '../room/useShareScope'
import { checkReturn as checkReturnVisit } from '../../utils/activationMetrics'
import { isGroupRoomId } from '../../utils/groupRoom'
import { trackEvent } from '../../utils/analytics'
import { t } from '../../i18n/translate'

export function usePrivateRoomSync(ctx) {
  // 상대 접속 상태: 그 방의 room-users에 상대가 있으면 접속 중, 없으면 오프라인(나갔다고 보지 않는다).
  // 'left'는 private-left 메시지로만, 'connecting'은 입장권으로 다시 들어가기 전까지 그대로 둔다.
  function syncPrivateStatuses() {
    const byRoom = ctx.socket.privateRoomDevices?.value || {}
    for (const r of ctx.privateRooms.rooms) {
      if (r.status === 'left' || r.status === 'connecting') continue
      const devs = byRoom[r.roomId]
      if (!Array.isArray(devs)) continue
      if (isGroupRoomId(r.roomId)) {
        // 그룹 방은 상대가 한 명이 아니다: 다른 기기가 하나라도 있으면 접속 중
        const me = ctx.socket.mySocketId?.value
        ctx.setStatusIfChanged(r, devs.some((d) => d.socketId !== me) ? 'online' : 'offline')
        continue
      }
      const peerDev = ctx.findPeerDevice(devs, r.peer)
      if (peerDev) ctx.privateRooms.setPeer(r.roomId, peerDev)
      ctx.setStatusIfChanged(r, peerDev ? 'online' : 'offline')
    }
  }
  watch(
    () => [ctx.socket.privateRoomDevices?.value, ctx.privateRooms.rooms.length],
    syncPrivateStatuses,
    { deep: true }
  )

  // 연결이 끊기면 서버 쪽 방 입장도 사라지므로, 다시 입장하기 전까지 "연결 중"으로 표시한다
  watch(
    () => ctx.socket.isConnected?.value,
    (connected) => {
      if (connected !== false) return
      for (const r of ctx.privateRooms.rooms) if (r.status !== 'left') ctx.privateRooms.setStatus(r.roomId, 'connecting')
    }
  )

  // 저장된 1:1 방을 시작하자마자 "연결 중…" 탭으로 보여 준다 (IndexedDB 불가 시 빈 목록)
  ctx.privateRooms.hydrate().then(() => checkReturnVisit(ctx.privateRooms.rooms.length > 0)).catch(() => {})

  let rejoinRunning = null
  /** 정원이 찬 그룹 방 안내는 방마다 한 번만 */
  const fullNotified = new Set()
  /** 저장된 입장권으로 1:1 방에 다시 들어간다 (registered/재연결/연결 복구 뒤) */
  function rejoinPrivateRooms() {
    if (!rejoinRunning) {
      rejoinRunning = doRejoinPrivateRooms()
        .catch((e) => console.warn('[App] 1:1 방 다시 입장 실패:', e?.message || e))
        .finally(() => { rejoinRunning = null })
    }
    return rejoinRunning
  }

  async function doRejoinPrivateRooms() {
    await ctx.privateRooms.hydrate()
    const targets = ctx.privateRooms.rooms.filter((r) => r.status !== 'left' && r.ticket)
    if (targets.length === 0 || typeof ctx.socket.joinPrivate !== 'function') return
    const res = await ctx.socket.joinPrivate(targets.map((r) => r.ticket))
    if (!res?.ok) return
    const me = ctx.socket.mySocketId?.value
    const joined = []
    for (const entry of res.rooms || []) {
      if (!ctx.privateRooms.has(entry.roomId)) continue
      ctx.privateRooms.setTicket(entry.roomId, entry.ticket)
      ctx.roomNames.syncEntry(entry).catch(() => {})
      const devs = Array.isArray(entry.devices) ? entry.devices : []
      const peerDev = devs.find((d) => d.socketId !== me) || null
      if (isGroupRoomId(entry.roomId)) {
        ctx.privateRooms.setStatus(entry.roomId, peerDev ? 'online' : 'offline')
        joined.push(entry.roomId)
        continue
      }
      if (peerDev) ctx.privateRooms.setPeer(entry.roomId, peerDev)
      ctx.privateRooms.setStatus(entry.roomId, peerDev ? 'online' : 'offline')
      joined.push(entry.roomId)
    }
    // 정원이 찬 그룹 방: 방 기록은 지우지 않고 오프라인으로 둔다 (다음 재접속 때 다시 들어가 본다)
    let fullNew = false
    for (const roomId of res.full || []) {
      if (!ctx.privateRooms.has(roomId)) continue
      ctx.privateRooms.setStatus(roomId, 'offline')
      if (!fullNotified.has(roomId)) { fullNotified.add(roomId); fullNew = true }
    }
    if (fullNew) ctx.notification.showInfo(t('group.full'))
    let expired = 0
    let expiredGroup = 0
    for (const ticket of res.invalid || []) {
      const r = targets.find((x) => x.ticket === ticket)
      if (!r) continue
      if (ctx.shareScope.scope.value === scopeForPrivateRoom(r.roomId)) ctx.shareScope.setScope('ip')
      ctx.privateRooms.removeRoom(r.roomId)
      if (isGroupRoomId(r.roomId)) expiredGroup++
      else expired++
    }
    // 1:1 방이 하나라도 만료됐으면 1:1 문구, 그룹 방만 만료됐으면 그룹 문구
    if (expired > 0) ctx.notification.showInfo(t('pair.expired'))
    else if (expiredGroup > 0) ctx.notification.showInfo(t('group.expired'))
    if (joined.length > 0) {
      trackEvent('pair_rejoin', { count: joined.length })
      ctx.textQueue.loadRooms(joined, { reconcile: true })
      // 방금 보낸 ip/global 목록 요청이 오는 중이면 같이 쓰고, 새로 들어간 방만 더 요청한다 (같은 방 두 번 요청·첫 응답 폐기 방지)
      await ctx.fileManager.loadFilesFromRooms(ctx.listRoomIds.value, { limit: ctx.FILE_PAGE_SIZE, reuseInflight: true })
    }
  }

  async function handlePrivateLeave(roomId) {
    if (!ctx.privateRooms.has(roomId)) return
    const res = await ctx.socket.leavePrivate?.(roomId)
    if (res && !res.ok && res.code !== 'NOT_MEMBER') {
      ctx.notification.showError(t(isGroupRoomId(roomId) ? 'group.leaveFailed' : 'pair.errors.leaveFailed'))
      return
    }
    trackEvent(isGroupRoomId(roomId) ? 'group_leave' : 'pair_leave')
    if (ctx.shareScope.scope.value === scopeForPrivateRoom(roomId)) ctx.shareScope.setScope('ip')
    ctx.privateRooms.removeRoom(roomId)
    ctx.fileManager.clearRoomFiles?.(roomId)
    ctx.textShare.clearTextsForRoom(roomId)
  }

  function handlePrivateLeftMessage(message) {
    if (!ctx.privateRooms.has(message.roomId)) return
    // 그룹 방은 다른 기기가 나가도 방은 그대로다 (기기 목록은 room-users로 갱신된다)
    if (isGroupRoomId(message.roomId)) return
    // 상대가 연결을 끊음: 화면에는 안내용으로 남기고 내 저장소에서는 지운다(setStatus가 처리)
    ctx.privateRooms.setStatus(message.roomId, 'left')
    ctx.notification.showInfo(t('pair.peerLeftToast'))
  }

  Object.assign(ctx, {
    syncPrivateStatuses,
    rejoinPrivateRooms,
    handlePrivateLeave,
    handlePrivateLeftMessage
  })
}
