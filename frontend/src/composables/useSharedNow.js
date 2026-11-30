import { ref } from 'vue'

/**
 * 1초 단위 공용 시계. 행/카드마다 setInterval을 만들지 않고 하나만 돌린다.
 * 구독자(acquire)가 있을 때만 돌고, 탭이 숨겨지면 멈췄다가 다시 보이면 즉시 갱신한다.
 */
const now = ref(Date.now())
let users = 0
let timer = null
let listening = false

function tick() {
  now.value = Date.now()
}

function onVisibility() {
  if (typeof document === 'undefined') return
  if (document.hidden) {
    clearInterval(timer)
    timer = null
  } else if (users > 0 && !timer) {
    tick()
    timer = setInterval(tick, 1000)
  }
}

/** 시계 사용을 시작한다. 반환된 함수를 부르면 해제(여러 번 불러도 한 번만 반영) */
export function acquireNow() {
  users++
  tick()
  if (!listening && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
    listening = true
  }
  if (!timer && !(typeof document !== 'undefined' && document.hidden)) timer = setInterval(tick, 1000)
  let released = false
  return () => {
    if (released) return
    released = true
    users = Math.max(0, users - 1)
    if (users === 0) {
      clearInterval(timer)
      timer = null
      if (listening) {
        document.removeEventListener('visibilitychange', onVisibility)
        listening = false
      }
    }
  }
}

export function useSharedNow() {
  return { now, acquireNow }
}
