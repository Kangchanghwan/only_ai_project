import { computed, toValue, watch, onBeforeUnmount } from 'vue'
import { useEventListener } from '@vueuse/core'
import { useOverlayStore } from '../../stores/overlay'

let seq = 0

/**
 * 시트·모달·선택 모드를 오버레이 스택에 올린다. 열리면 쌓이고, 닫히거나 사라지면 빠진다.
 * 브라우저 뒤로 가기는 맨 위 오버레이 하나만 닫는다(onBack, 없으면 onClose). Esc 도 맨 위일 때만 onClose 를 부른다.
 *
 * @param {string} id 이름(여러 개가 같이 열려도 겹치지 않게 내부에서 번호를 붙인다)
 * @param {object} opts
 * @param {import('vue').MaybeRefOrGetter<boolean>} opts.open 열림 여부
 * @param {() => void} opts.onClose 닫기 (부모에게 close 를 알리는 함수)
 * @param {() => (boolean|void)} [opts.onBack] 뒤로 가기 처리. false 를 돌려주면 닫기를 거부한다. 없으면 onClose
 * @param {boolean} [opts.modal=true] false 면 모달 수에 세지 않는다 (선택 모드 등)
 * @param {boolean} [opts.esc=true] Esc 로도 닫을지 (자체 Esc 처리가 있으면 false)
 */
export function useOverlay(id, { open, onClose, onBack, modal = true, esc = true } = {}) {
  const store = useOverlayStore()
  const uid = `${id}#${++seq}`
  const isOpen = computed(() => !!toValue(open))
  const isTop = computed(() => store.topId === uid)
  watch(isOpen, (on) => {
    if (on) store.push({ id: uid, modal, onBack: onBack || (() => { onClose?.() }) })
    else store.remove(uid)
  }, { immediate: true, flush: 'sync' })
  onBeforeUnmount(() => store.remove(uid))
  if (esc) {
    useEventListener(() => (isOpen.value ? document : null), 'keydown', (e) => {
      if (e.key !== 'Escape' || !isTop.value) return
      e.preventDefault()
      onClose?.()
    })
  }
  return { isTop, close: () => onClose?.() }
}
