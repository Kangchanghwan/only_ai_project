/** 길게 누르기(기본 450ms): 손가락이 움직이거나 떼면 취소. 길게 눌렀으면 뒤따르는 click 은 한 번 삼킨다 */
export function useLongPress(onLong, { ms = 450, move = 10 } = {}) {
  let timer = null
  let sx = 0
  let sy = 0
  let fired = false
  let firedAt = 0
  const cancel = () => { clearTimeout(timer); timer = null }
  return {
    onPointerdown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      fired = false
      sx = e.clientX
      sy = e.clientY
      cancel()
      timer = setTimeout(() => { timer = null; fired = true; firedAt = Date.now(); onLong(e) }, ms)
    },
    onPointermove(e) {
      if (timer && (Math.abs(e.clientX - sx) > move || Math.abs(e.clientY - sy) > move)) cancel()
    },
    onPointerup: cancel,
    onPointercancel: cancel,
    onPointerleave: cancel,
    /** click 캡처 단계에서 호출: 길게 누른 직후 click 이면 true */
    swallowClick() {
      const recent = fired && Date.now() - firedAt < 1500
      fired = false
      return recent
    }
  }
}
