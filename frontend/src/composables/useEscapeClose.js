import { watch, onBeforeUnmount } from 'vue'
import { useEventListener } from '@vueuse/core'

/**
 * 모달이 열려 있는 동안 Escape로 닫는다.
 * @param {() => boolean} isOpen 열림 여부
 * @param {() => void} close 닫기 동작
 */
export function useEscapeClose(isOpen, close) {
  // 열려 있는 동안에만 document 버블 단계에서 듣는다 (target 이 null 이면 VueUse 가 듣지 않는다)
  useEventListener(() => (isOpen() ? document : null), 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close() }
  })
}
