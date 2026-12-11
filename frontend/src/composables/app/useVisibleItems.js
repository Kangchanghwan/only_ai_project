// App.vue 에서 옮겨 온 "useVisibleItems" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref, computed, watch } from 'vue'
import { isPrivateScope } from '../../composables/useShareScope'

export function useVisibleItems(ctx) {
  // 현재 선택된 scope('ip'|'global')에 대응하는 룸 ID — 피드 필터링/업로드 대상 공통 기준
  const activeRoomId = computed(() => ctx.roomStore.activeRoomId)

  // 화면에 표시할 파일/텍스트를 활성 scope로 필터링한다.
  // 실제 데이터 로딩(loadFilesFromRooms, 소켓 수신)은 두 룸 모두 백그라운드로 계속 진행되며,
  // 필터링은 표시 시점에만 적용되므로 탭 전환은 네트워크 요청 없이 즉시 반영된다.
  const visibleFiles = computed(() => ctx.itemsStore.visibleFiles)
  // 보관 남은 시간 표시·만료 정리용 시계 (15초마다)
  const nowTick = ref(Date.now())
  ctx.nowTimer = null
  let lastListSync = 0
  /** 방 목록을 서버와 다시 맞춘다. 올린 직후·탭이 다시 보일 때 (모바일 브라우저가 파일 고르는 사이 탭을 멈춰도 목록이 어긋나지 않게) */
  function syncFileList(minGapMs = 4000) {
    const now = Date.now()
    if (now - lastListSync < minGapMs || ctx.roomManager.roomIds.value.length === 0) return
    lastListSync = now
    Promise.resolve(ctx.fileManager.loadFilesFromRooms(ctx.allRoomIds.value, { limit: ctx.FILE_PAGE_SIZE })).catch(() => {})
  }
  function onNowVisibility() {
    if (document.hidden) return
    syncFileList()
    nowTick.value = Date.now()
    ctx.textQueue.expire(nowTick.value)
  }
  /** 삭제 되돌리기 대기 중이라 화면에서만 숨긴 글 id */
  const visibleTexts = computed(() => {
    void nowTick.value // 15초마다 다시 계산 (텍스트가 바뀔 때도 다시 계산되므로 시각은 지금 값을 쓴다)
    const now = Date.now()
    return ctx.itemsStore.visibleTextItems
      .map((t) => {
        const queued = ctx.textQueue.isQueued(t, now)
        return { ...t, expiresAt: queued ? t.expiresAt : undefined, remainingMs: queued ? t.expiresAt - now : 0, canCancel: ctx.textQueue.canCancel(t, now) }
      })
  })

  /** 현재 범위에서 텍스트를 받을 수 있는 다른 기기 수 (나 제외) */
  const textReceiverCount = computed(() => ctx.devicesStore.textReceiverCount)

  /**
   * 지금 범위로 보내는 텍스트를 어떻게 보관하는지:
   * 'private' 1:1 방 키 암호문 | 'locked' 범위 잠금 암호문 | 'plain' 평문 | 'none' 보관 안 함(구버전 백엔드)
   */
  const textStorageMode = computed(() => {
    if (ctx.textQueue.supported.value === false) return 'none'
    const scope = ctx.shareScope.scope.value
    if (isPrivateScope(scope)) return 'private'
    return ctx.lockState.isLocked(scope) ? 'locked' : 'plain'
  })

  // 비밀번호를 확인하면(잠긴 파일을 풀었거나 잠금을 켬) 같은 묶음의 잠긴 텍스트도 푼다
  watch(() => ctx.lockState.version, () => ctx.textQueue.unlockKnown())

  // 이벤트 리스너 cleanup 함수들을 저장
  ctx.cleanupUserLeft = null
  ctx.cleanupOnMessage = null

  Object.assign(ctx, {
    activeRoomId,
    visibleFiles,
    nowTick,
    syncFileList,
    onNowVisibility,
    visibleTexts,
    textReceiverCount,
    textStorageMode
  })
}
