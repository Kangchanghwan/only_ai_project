import { useOverlay } from './useOverlay'

let n = 0

/**
 * 모달이 열려 있는 동안 Escape(맨 위일 때만)와 브라우저 뒤로 가기로 닫는다. 오버레이 스택(useOverlay)에 올라간다.
 * @param {() => boolean} isOpen 열림 여부
 * @param {() => void} close 닫기 동작
 * @param {{ modal?: boolean }} [opts]
 */
export function useEscapeClose(isOpen, close, opts = {}) {
  return useOverlay(`esc-${++n}`, { open: isOpen, onClose: close, modal: opts.modal })
}
