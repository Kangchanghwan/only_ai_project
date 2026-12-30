import { watch } from 'vue'
import { privateRoomIdOfScope } from '../room/useShareScope'

/** 1:1·그룹 방에 다시 들어가기를 기다리는 상한. 넘으면 예전처럼 그대로 보내 본다 */
export const PRIVATE_JOIN_WAIT_MS = 10000

const joiningRoom = (ctx, scope) => {
  const id = privateRoomIdOfScope(scope)
  return id ? ctx.privateRooms?.rooms?.find((r) => r.roomId === id && r.status === 'connecting') : undefined
}

/** 아직 보낼 수 없어 기다려야 하는가: 서버에 연결되지 않았거나, 그 방에 다시 들어가는 중 */
export const mustWait = (ctx, scope) => ctx.roomManager.roomIds.value.length === 0 || !!joiningRoom(ctx, scope)

/**
 * 보낼 수 있을 때까지 기다린다. 연결하지 못한 상태였으면 다시 연결해 본다.
 * @returns {Promise<boolean>} 끝내 연결하지 못했으면 false (호출한 쪽이 내용을 지키고 다시 보내기를 보여 준다)
 */
export async function waitUntilSendable(ctx, scope) {
  if (ctx.roomManager.roomIds.value.length === 0) {
    await ctx.connectToRoom?.()
    if (ctx.roomManager.roomIds.value.length === 0) return false
  }
  if (joiningRoom(ctx, scope)) {
    await new Promise((resolve) => {
      const finish = () => { clearTimeout(timer); stop(); resolve() }
      const timer = setTimeout(finish, PRIVATE_JOIN_WAIT_MS)
      const stop = watch(() => !joiningRoom(ctx, scope), (ready) => { if (ready) finish() })
    })
  }
  return true
}
