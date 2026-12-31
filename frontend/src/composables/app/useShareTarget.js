// App.vue 에서 옮겨 온 "useShareTarget" 구간. 공유 이름은 ctx(앱 컨텍스트 객체)로 주고받는다.
import { ref } from 'vue'

export function useShareTarget(ctx) {
  // ========================================
  // 라이프사이클 훅
  // ========================================

  // 모바일 Share Sheet 확인 시트 상태
  const isShareConfirmOpen = ref(false)
  const shareConfirmSummary = ref({ fileCount: 0, hasText: false, fileNames: [], text: '' })
  let shareConfirmResolve = null

  /**
   * 확인 시트를 열고 사용자가 scope를 고르거나 취소할 때까지 대기한다.
   * 취소 시 null을 resolve한다.
   */
  function requestShareConfirmation(files, text) {
    shareConfirmSummary.value = { fileCount: files.length, hasText: Boolean(text), fileNames: files.map((f) => f.name), text }
    isShareConfirmOpen.value = true
    return new Promise((resolve) => {
      shareConfirmResolve = resolve
    })
  }

  function handleShareConfirm(scope) {
    isShareConfirmOpen.value = false
    shareConfirmResolve?.(scope)
    shareConfirmResolve = null
  }

  function handleShareCancel() {
    isShareConfirmOpen.value = false
    shareConfirmResolve?.(null)
    shareConfirmResolve = null
  }

  /**
   * 공유받은 내용은 전송이 성공할 때까지 이 함수의 메모리에만 들고 있는다 (저장소·서버에 따로 남기지 않음).
   * 보내지 못하면 확인 시트를 다시 띄우고, 취소하면 버린다.
   */
  async function sendShared(files, text) {
    while (files.length > 0 || text) {
      const scope = await requestShareConfirmation(files, text)
      if (!scope) {
        console.log('[App] 사용자가 공유를 취소함')
        return
      }
      // 첫 연결이 실패했으면 다시 붙어 본다 (실패한 소켓은 connectToRoom이 이미 끊었다)
      if (ctx.roomManager.roomIds.value.length === 0) {
        await ctx.connectToRoom()
        if (ctx.roomManager.roomIds.value.length === 0) continue
      }

      // 고른 곳(방·전체 공유 등)으로 화면도 옮긴다. 안 그러면 파일은 방에 올라가는데 화면은 같은 네트워크 탭에 남는다
      if (ctx.shareScope.scope.value !== scope) ctx.shareScope.setScope(scope)

      if (files.length > 0) {
        // 전송 단계에 들어간 파일은 진행 카드(실패 시 '다시 시도')가 맡는다: 두 번 보내지 않도록 여기서 뺀다
        let attempted = false
        const ok = await ctx.uploadFiles(files, scope, undefined, { onAttempt: () => { attempted = true } })
        if (ok || attempted) files = []
      }

      if (text && await ctx.handleAddText(text, scope)) text = ''
    }
  }

  /**
   * Service Worker에서 공유 데이터를 가져와 확인 시트를 거쳐 업로드/텍스트 공유 처리
   */
  async function handleShareTargetData() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
      console.warn('[App] Service Worker not ready for share target')
      return
    }

    try {
      const data = await new Promise((resolve, reject) => {
        const channel = new MessageChannel()
        const timeout = setTimeout(() => reject(new Error('SW timeout')), 3000)

        channel.port1.onmessage = (event) => {
          clearTimeout(timeout)
          resolve(event.data?.data || null)
        }

        navigator.serviceWorker.controller.postMessage(
          { type: 'GET_SHARE_DATA' },
          [channel.port2]
        )
      })

      if (!data) {
        console.log('[App] No share data from SW')
        return
      }

      const fileList = data.files && data.files.length > 0 ? Array.from(data.files) : []
      const textParts = [data.title, data.text, data.url].filter(Boolean)
      const combinedText = textParts.join('\n').trim()

      if (fileList.length === 0 && !combinedText) {
        console.log('[App] Share target 데이터에 파일/텍스트가 없어 확인 시트를 생략')
        return
      }

      await sendShared(fileList, combinedText)
    } catch (error) {
      console.error('[App] Share target 처리 실패:', error)
    }
  }

  Object.assign(ctx, {
    isShareConfirmOpen,
    shareConfirmSummary,
    handleShareConfirm,
    handleShareCancel,
    handleShareTargetData
  })
}
