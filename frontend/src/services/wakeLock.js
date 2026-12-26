import { watch } from 'vue'

/**
 * 보내거나 받는 동안 화면이 저절로 꺼지지 않게 한다 (꺼지면 브라우저가 전송을 멈춘다).
 * 여러 전송이 겹치면 마지막 하나가 끝날 때 놓는다. 다른 앱에 다녀오면 브라우저가 스스로 풀기 때문에 돌아왔을 때 다시 잡는다.
 * 지원하지 않거나 거절되면(배터리 절약 모드 등) 조용히 넘어간다.
 */
let holders = 0
let sentinel = null
let requesting = false
let listening = false

const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

async function sync() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock) return
  if (holders === 0) {
    const s = sentinel
    sentinel = null
    if (s) await s.release().catch(() => {})
    return
  }
  if (sentinel || requesting || !visible()) return
  requesting = true
  try {
    const s = await navigator.wakeLock.request('screen')
    s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null })
    sentinel = s
  } catch {
    /* 못 잡아도 전송은 그대로 한다 */
  } finally {
    requesting = false
  }
  // 요청하는 사이에 전송이 끝났으면 바로 놓는다
  if (holders === 0) await sync()
}

/** 화면을 켜 둔다. 돌려준 함수를 부르면 놓는다 (여러 번 불러도 한 번만 센다) */
export function holdScreen() {
  if (!listening && typeof document !== 'undefined') {
    listening = true
    document.addEventListener('visibilitychange', () => { if (visible()) sync() })
  }
  holders += 1
  sync()
  let held = true
  return () => {
    if (!held) return
    held = false
    holders -= 1
    sync()
  }
}

export async function withScreenOn(fn) {
  const release = holdScreen()
  try {
    return await fn()
  } finally {
    release()
  }
}

/** 진행 카드(업로드·ZIP·변환)가 하나라도 진행 중이면 화면을 켜 둔다 */
export function keepScreenOnWhileUploading(uploads) {
  let release = null
  const stop = watch(() => [...(uploads?.value?.values() || [])].some((u) => u.status === 'uploading'), (busy) => {
    if (busy && !release) release = holdScreen()
    else if (!busy && release) { release(); release = null }
  }, { immediate: true })
  return () => {
    stop()
    release?.()
    release = null
  }
}
