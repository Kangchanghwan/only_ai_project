// App.vue 에서 옮겨 온 "usePresenceFlow" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { onUnmounted, ref, watch } from 'vue'
import { roomDisplayName } from '../../utils/roomDisplayName'
import { isGroupRoomId } from '../../utils/groupRoom'
import { trackEvent } from '../../utils/analytics'
import { shouldSkipPresenceToast, trackPresenceSkipped } from '../../utils/crowdedPresence'
import { createRoomPresence, presenceKey } from '../../utils/roomPresence'
import { isValidIdentity, identityName, describeConnected, animalEmoji } from '../../utils/identity'
import { t } from '../../i18n/translate'

export function usePresenceFlow(ctx) {
  // 기기가 들어오고 나가면 어느 방인지 붙여 토스트로 알린다 (같은 네트워크·내 그룹 방).
  // 이름표(동물)로 세므로 잠깐 끊겼다 돌아온 기기는 알리지 않는다(나감은 20초 기다림). 전체 공유는 모르는 사람이라 알리지 않는다.
  function presenceRoomName(roomKey) {
    const r = ctx.privateRooms.rooms.find((x) => x.roomId === roomKey)
    return r ? roomDisplayName(ctx.privateRooms.rooms, r.roomId, t('group.unnamed')) : t('group.unnamed')
  }
  function presenceToast(kind, roomKey, device) {
    if (!isValidIdentity(device?.identity)) return
    // 초대 시트가 "들어왔어요"를 이미 알렸거나 곧 알릴 방은 같은 토스트를 또 띄우지 않는다
    if (kind === 'join' && roomKey !== 'ip' && ctx.groupRooms.recentlyAnnounced?.(roomKey)) return
    // 기기가 많은 같은 네트워크(교실 등)는 조용히. 기기 수는 기기 카드의 "다른 기기 N대"로 보인다
    const others = presence.count(roomKey)
    if (shouldSkipPresenceToast(roomKey, others)) { trackPresenceSkipped(others); return }
    const emoji = animalEmoji(device.identity.animal)
    // 들어옴은 기기·브라우저까지, 나감은 이름만
    const who = kind === 'join' ? `${emoji} ${describeConnected(device, t)}` : `${emoji} ${identityName(device.identity, t)}`
    const key = `presence.${kind === 'join' ? 'joined' : 'left'}${roomKey === 'ip' ? 'Ip' : 'Room'}`
    ctx.notification.showInfo(t(key, { who, room: roomKey === 'ip' ? '' : presenceRoomName(roomKey) }))
    trackEvent(kind === 'join' ? 'new_device_toast' : 'device_left_toast', { scope: roomKey === 'ip' ? 'ip' : 'room' })
  }
  const presence = createRoomPresence({
    onJoin: (roomKey, device) => presenceToast('join', roomKey, device),
    onLeave: (roomKey, device) => presenceToast('leave', roomKey, device),
  })
  const presenceMe = () => ({
    mySocketId: ctx.socket.mySocketId.value,
    myKey: isValidIdentity(ctx.socket.myIdentity?.value) ? presenceKey({ identity: ctx.socket.myIdentity.value }) : null,
  })
  watch(
    () => ctx.socket.ipRoomDevices.value,
    (devices) => presence.update('ip', devices, presenceMe())
  )
  watch(
    () => [ctx.socket.privateRoomDevices?.value, ctx.privateRooms.rooms.map((r) => `${r.roomId}:${r.status}`).join('|')],
    () => {
      const byRoom = ctx.socket.privateRoomDevices?.value || {}
      const mine = new Set()
      for (const r of ctx.privateRooms.rooms) {
        if (!isGroupRoomId(r.roomId) || r.status === 'left') continue
        mine.add(r.roomId)
        if (r.status === 'connecting') continue
        if (Array.isArray(byRoom[r.roomId])) presence.update(r.roomId, byRoom[r.roomId], presenceMe())
      }
      for (const roomId of Object.keys(byRoom)) if (!mine.has(roomId)) presence.forget(roomId)
    }
  )
  // 초대 시트가 열린 방에 새 기기가 들어오면 알리고 시트를 닫는다
  watch(
    () => ctx.socket.privateRoomDevices?.value,
    (byRoom) => {
      for (const [roomId, devices] of Object.entries(byRoom || {})) ctx.groupRooms.handleRoomDevices?.(roomId, devices)
    },
    { deep: true }
  )
  onUnmounted(() => presence.dispose())

  async function handleRerollIdentity() {
    const result = await ctx.socket.rerollIdentity()
    if (result?.ok) trackEvent('identity_reroll')
    // 이름이 그대로일 때만 '잠시 후 다시' 안내를 띄운다 (바뀌었을 땐 안내 없이 버튼만 잠깐 잠근다)
    else if (result?.error === 'cooldown' || result?.error === 'COOLDOWN') ctx.notification.showInfo(t('mobile.rerollWait'))
  }

  const currentRoute = ref({ type: 'home' })

  Object.assign(ctx, {
    presence,
    handleRerollIdentity,
    currentRoute
  })
}
