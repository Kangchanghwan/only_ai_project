// App.vue 에서 옮겨 온 "useAppBoot" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { onMounted, onUnmounted } from 'vue'
import { parseRoute } from '../../utils/router'
import { parseInvite } from '../../utils/groupInvite'
import { parseSendLink } from '../../utils/sendLink'
import { registerAgentTools } from '../../agent/webmcp'

export function useAppBoot(ctx) {
  onMounted(async () => {
    // 잠긴 파일 링크는 index.html이 주소창에서 미리 지우고 window.__csLockedLink에 옮겨 둔다
    const hash = window.__csLockedLink || window.location.hash
    window.__csLockedLink = undefined
    ctx.currentRoute.value = parseRoute(hash)
    const sendHash = window.__csSendLink || hash
    window.__csSendLink = undefined
    const sendText = parseSendLink(sendHash)
    // 그룹 방 초대 링크(#/pv?...)도 index.html이 주소창에서 미리 지우고 window.__csGroupInvite에 옮겨 둔다. 열어도 자동 입장하지 않는다
    const inviteHash = window.__csGroupInvite || (hash.startsWith('#/pv?') ? hash : undefined)
    window.__csGroupInvite = undefined

    console.log('[App] 라우트 파싱 결과:', ctx.currentRoute.value)

    // 다운로드 페이지인 경우 소켓 연결하지 않고 바로 렌더링
    if (ctx.currentRoute.value.type === 'download') {
      console.log('[App] 다운로드 페이지 렌더링')
      return
    }

    // 잠긴 파일 링크도 룸에 접속하지 않고 그 파일 하나만 받는다
    if (ctx.currentRoute.value.type === 'locked' || ctx.currentRoute.value.type === 'locked-invalid') return

    // share-target 파라미터 감지
    const isShareTarget = new URLSearchParams(window.location.search).has('share-target')

    // 프리렌더 중에는 소켓에 연결하지 않아 정적 HTML에 접속 상태·토스트·룸 파일 목록이 구워지지 않게 한다
    if (window.__PRERENDER__) return

    registerAgentTools(ctx)
    ctx.applyGlobalQrArrival()
    ctx.applyEditStartArrival()

    window.addEventListener('cs-send-link', ctx.onSendLinkEvent)
    window.addEventListener('cs-group-invite', ctx.onGroupInviteEvent)
    window.addEventListener('cs-qr-code', ctx.onQrCodeEvent)
    if (window.__csQrCode) ctx.takeQrCode()
    else if (window.__csQrNoHash) ctx.qrArrival.markNoHash()
    window.__csQrNoHash = undefined
    ctx.qrHost.start()
    // 확인 시트를 먼저 띄운다 (소켓 등록은 "들어가기"를 누른 뒤 기다린다)
    if (inviteHash) ctx.groupRooms.acceptInvite(parseInvite(inviteHash))

    // 보관 남은 시간 갱신 + 만료된 잠긴 텍스트 정리
    // 탭이 숨겨져 있거나 만료 시각이 있는 글이 없으면 건너뛴다
    ctx.nowTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      if (!ctx.textShare.sharedTexts.value.some((x) => typeof x.expiresAt === 'number')) return
      ctx.nowTick.value = Date.now()
      ctx.textQueue.expire(ctx.nowTick.value)
    }, 15000)
    document.addEventListener('visibilitychange', ctx.onNowVisibility)

    // 도착 알림: 지원 여부 확인 + 구독 맞춤, 알림 클릭으로 열렸는지 확인
    navigator.serviceWorker?.addEventListener('message', ctx.onServiceWorkerMessage)
    // 연결되기 전에 붙여넣어도 받아 두었다가 보낸다
    document.addEventListener('paste', ctx.handlePaste)
    // 공유 룸에 연결 (목록 REST는 소켓 등록 때 받는 룸 토큰이 있어야 해서 연결 직후 바로 나간다)
    await ctx.connectToRoom()
    // 도착 알림 키 확인(GET /api/push/key)은 목록 요청이 나간 뒤로 미룬다: 느린 회선에서 같은 연결을 두고 다투지 않게
    ctx.push.init().then(() => ctx.push.sync()).catch(() => {})
    ctx.askPushTarget().then(ctx.handlePushTarget).catch(() => {})

    // Web Share Target으로 진입한 경우 공유 데이터 처리
    if (isShareTarget) {
      console.log('[App] Share target 감지, 공유 데이터 처리 중...')
      await ctx.handleShareTargetData()
    }

    // 텍스트 미리 채우기 링크: 입력란만 채운다. 전송은 사용자가 '공유'를 눌러야 한다
    if (sendText) await ctx.applySendLink(sendText)
    // 연결하는 동안 해시가 바뀌어 들어온 링크도 처리
    ctx.onSendLinkEvent()

    // URL을 깨끗하게 정리
    window.history.replaceState(null, '', window.location.pathname)
  })

  onUnmounted(() => {
    clearInterval(ctx.nowTimer)
    ctx.offReconnected?.()
    ctx.offIpRoomChanged?.()
    document.removeEventListener('visibilitychange', ctx.onNowVisibility)
    navigator.serviceWorker?.removeEventListener('message', ctx.onServiceWorkerMessage)
    if (ctx.cleanupUserLeft) ctx.cleanupUserLeft()
    if (ctx.cleanupFileReceived) ctx.cleanupFileReceived()
    if (ctx.cleanupOnMessage) ctx.cleanupOnMessage()
    document.removeEventListener('paste', ctx.handlePaste)
    window.removeEventListener('cs-send-link', ctx.onSendLinkEvent)
    window.removeEventListener('cs-group-invite', ctx.onGroupInviteEvent)
    window.removeEventListener('cs-qr-code', ctx.onQrCodeEvent)
    ctx.qrArrival.destroy()
    ctx.pairFlow.destroy()
    ctx.socket.destroy()
  })
}
