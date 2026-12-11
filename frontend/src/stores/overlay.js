import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

/**
 * 열려 있는 오버레이(시트·모달·선택 모드)의 스택과 브라우저 뒤로 가기 처리.
 *
 * - 오버레이가 열릴 때마다 history.pushState({ __overlay: 1 }) 한 칸을 쌓는다 (칸 수 = 스택 길이).
 *   칸은 사용자가 누른 순간(사용자 활동이 있을 때)에 쌓아야 한다: 뒤로 가기 처리 중에 몰래 쌓은 칸은 삼성 인터넷·크롬이
 *   "사용자 활동 없이 쌓인 기록"으로 보고 건너뛰어, 다음 뒤로 가기에 앱이 이전 페이지로 나가 버린다.
 * - 뒤로 가기(popstate)가 오면 맨 위 오버레이 하나의 onBack 만 실행하고 그 칸은 브라우저가 이미 소비했다.
 *   onBack 이 false 를 돌려주면 닫기를 거부하고 칸을 다시 쌓는다(거부할 때만).
 * - 코드로 오버레이를 닫으면 history.back() 으로 그 칸을 치우고, 그때 오는 popstate 는 무시한다(pendingBack 개수).
 * - modalCount: modal 오버레이 수 (스크롤 잠금·배경 처리에 쓸 수 있다. 지금은 body 의 data-overlay-count 만 맞춘다).
 */
const MARK = '__overlay'
const PENDING_MS = 1000

export const useOverlayStore = defineStore('overlay', () => {
  const stack = ref([]) // [{ id, onBack, modal }]
  let pendingBack = 0 // 코드로 history.back() 을 부른 횟수 (그 popstate 는 무시한다)
  let pendingTimer = null
  let listening = false
  let entries = 0 // 우리가 쌓은 칸 중 아직 남은 수
  let settling = false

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
    entries++
    try { history.pushState({ ...(history.state && typeof history.state === 'object' ? history.state : {}), [MARK]: 1 }, '', location.href) } catch { /* history 를 못 쓰는 환경 */ }
  }
  // 정산: 스택 길이(목표 칸 수)와 실제 남은 칸 수(entries)의 순변화만 history 에 적용한다.
  // 같은 틱의 닫기 1 + 열기 1 은 0 이라 history 를 건드리지 않고 칸을 재사용한다.
  // back/go 는 비동기라, popstate 가 오기 전에는 정산을 미룬다(그 사이 pushState 가 끼면 back 이 새 칸을 지운다).
  function scheduleSettle() {
    if (settling) return
    settling = true
    queueMicrotask(settle)
  }
  function settle() {
    settling = false
    if (pendingBack > 0) return // popstate(또는 타임아웃) 뒤에 다시 정산한다
    const diff = stack.value.length - entries
    if (diff > 0) {
      for (let i = 0; i < diff; i++) pushEntry()
    } else if (diff < 0) {
      const n = -diff
      entries -= n
      pendingBack++ // go(-n) 은 popstate 한 번
      clearTimeout(pendingTimer)
      pendingTimer = setTimeout(() => { pendingBack = 0; scheduleSettle() }, PENDING_MS)
      try { if (n === 1) history.back(); else history.go(-n) } catch { pendingBack = 0 }
    }
  }
  function syncBody() {
    if (typeof document === 'undefined') return
    if (modalCount.value > 0) document.body.setAttribute('data-overlay-count', String(modalCount.value))
    else document.body.removeAttribute('data-overlay-count')
  }
  function onPop() {
    if (pendingBack > 0) { pendingBack--; if (pendingBack === 0) { clearTimeout(pendingTimer); scheduleSettle() } return }
    const top = stack.value[stack.value.length - 1]
    if (!top) return
    entries = Math.max(0, entries - 1)
    // 먼저 스택에서 빼 둔다: onBack 이 부모의 상태를 바꿔 컴포넌트의 watch 가 remove 를 부르더라도 칸을 또 치우지 않게
    stack.value = stack.value.filter((o) => o !== top)
    syncBody()
    let res
    try { res = top.onBack?.() } catch { res = undefined }
    if (res === false) { // 닫기 거부: 스택과 칸을 되돌려 그 자리에 머문다
      stack.value = [...stack.value, top]
      syncBody()
      scheduleSettle()
    }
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
    syncBody()
    scheduleSettle()
  }
  /** 코드로 닫는다 (뒤로 가기로 이미 닫힌 것은 없으니 무시) */
  function remove(id) {
    if (!stack.value.some((o) => o.id === id)) return
    stack.value = stack.value.filter((o) => o.id !== id)
    syncBody()
    scheduleSettle() // 칸 정리는 정산 단계에서
  }
  const isTop = (id) => topId.value === id

  /** 시험용: 스택과 리스너를 비운다 */
  function reset() {
    if (typeof window !== 'undefined') window.removeEventListener('popstate', onPop)
    listening = false
    stack.value = []
    pendingBack = 0
    entries = 0
    clearTimeout(pendingTimer)
    syncBody()
  }

  return { stack, topId, modalCount, push, remove, isTop, reset }
})
