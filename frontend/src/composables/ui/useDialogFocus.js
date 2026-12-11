import { watch, nextTick, onBeforeUnmount } from 'vue'
import { useEscapeClose } from './useEscapeClose'

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * 팝업·시트 공통 접근성: 열리면 첫 항목으로 포커스, Esc로 닫기, 닫히면 열었던 버튼으로 포커스를 돌려준다.
 * @param {() => boolean} isOpen 열림 여부
 * @param {() => HTMLElement|null} getRoot 팝업 루트
 * @param {() => void} close 닫기
 */
export function useDialogFocus(isOpen, getRoot, close) {
  let opener = null
  useEscapeClose(isOpen, close)
  watch(isOpen, async (open, was) => {
    if (open && !was) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      await nextTick()
      getRoot()?.querySelector(FOCUSABLE)?.focus()
    } else if (!open && was) {
      const el = opener
      opener = null
      await nextTick()
      if (el && document.contains(el)) el.focus()
    }
  }, { flush: 'post' })
  onBeforeUnmount(() => { opener = null })
}
