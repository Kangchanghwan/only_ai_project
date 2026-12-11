import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

/**
 * 열려 있는 오버레이(시트·모달·선택 모드)의 스택과 브라우저 뒤로 가기 처리.
 *
 * - 스택이 비어 있다가 첫 오버레이가 열릴 때만 history.pushState({ __overlay: 1 }) 한 칸을 쌓는다 (스택 전체가 한 칸을 공유).
 * - 뒤로 가기(popstate)가 오면 맨 위 오버레이 하나의 onBack 만 실행한다. onBack 이 false 를 돌려주면 닫기를 거부하고 칸을 다시 쌓는다.
 *   닫은 뒤 스택이 남아 있으면 칸을 다시 쌓아 다음 뒤로 가기도 오버레이 하나씩 닫게 한다.
 * - 코드로 마지막 오버레이를 닫으면 history.back() 으로 칸을 치우고, 그때 오는 popstate 는 무시한다(pendingBack).
 * - modalCount: modal 오버레이 수 (스크롤 잠금·배경 처리에 쓸 수 있다. 지금은 body 의 data-overlay-count 만 맞춘다).
 */
const MARK = '__overlay'
const PENDING_MS = 1000

export const useOverlayStore = defineStore('overlay', () => {
  const stack = ref([]) // [{ id, onBack, modal }]
  let entryOwned = false // 우리가 쌓은 history 칸이 있는가
  let pendingBack = false // 코드로 history.back() 을 부른 뒤 오는 popstate 를 무시하기 위해
  let pendingTimer = null
  let listening = false

  const topId = computed(() => stack.value[stack.value.length - 1]?.id || null)
  const modalCount = computed(() => stack.value.filter((o) => o.modal).length)

  function clearStale() {
    // 새로고침 등으로 남은 칸 표시를 지운다 (주소·다른 상태는 그대로)
    try {
      const st = history.state
      if (st && typeof st === 'object' && st[MARK]) {
        const { [MARK]: _drop, ...rest } = st
        history.replaceState(Object.keys(rest).length ? rest : null, '')
      }
    } catch { /* history 를 못 쓰는 환경 */ }
  }
  function pushEntry() {
    try { history.pushState({ ...(history.state && typeof history.state === 'object' ? history.state : {}), [MARK]: 1 }, '', location.href); entryOwned = true } catch { entryOwned = false }
  }
  function backEntry() {
    entryOwned = false
    pendingBack = true
    clearTimeout(pendingTimer)
    pendingTimer = setTimeout(() => { pendingBack = false }, PENDING_MS) // popstate 가 끝내 안 오는 환경 대비
    try { history.back() } catch { pendingBack = false }
  }
  function syncBody() {
    if (typeof document === 'undefined') return
    if (modalCount.value > 0) document.body.setAttribute('data-overlay-count', String(modalCount.value))
    else document.body.removeAttribute('data-overlay-count')
  }
  function onPop() {
    if (pendingBack) { pendingBack = false; clearTimeout(pendingTimer); return }
    entryOwned = false // 브라우저가 우리 칸을 소비했다
    const top = stack.value[stack.value.length - 1]
    if (!top) return
    let res
    try { res = top.onBack?.() } catch { res = undefined }
    if (res === false) { pushEntry(); return } // 닫기 거부: 칸을 되돌려 그 자리에 머문다
    stack.value = stack.value.filter((o) => o !== top)
    syncBody()
    if (stack.value.length > 0) pushEntry()
  }
  function listen() {
    if (listening || typeof window === 'undefined') return
    listening = true
    clearStale()
    window.addEventListener('popstate', onPop)
  }

  /** 오버레이를 연다 (같은 id 가 이미 있으면 무시) */
  function push(item) {
    listen()
    if (stack.value.some((o) => o.id === item.id)) return
    stack.value = [...stack.value, { modal: true, ...item }]
    if (!entryOwned) pushEntry()
    syncBody()
  }
  /** 코드로 닫는다 (뒤로 가기로 이미 닫힌 것은 없으니 무시) */
  function remove(id) {
    if (!stack.value.some((o) => o.id === id)) return
    stack.value = stack.value.filter((o) => o.id !== id)
    syncBody()
    if (stack.value.length === 0 && entryOwned) {
      // 같은 틱에 다른 오버레이가 이어서 열리면(확인창 → 다음 시트) 칸을 그대로 재사용한다
      Promise.resolve().then(() => { if (stack.value.length === 0 && entryOwned) backEntry() })
    }
  }
  const isTop = (id) => topId.value === id

  /** 시험용: 스택과 리스너를 비운다 */
  function reset() {
    if (typeof window !== 'undefined') window.removeEventListener('popstate', onPop)
    listening = false
    stack.value = []
    entryOwned = false
    pendingBack = false
    clearTimeout(pendingTimer)
    syncBody()
  }

  return { stack, topId, modalCount, push, remove, isTop, reset }
})
