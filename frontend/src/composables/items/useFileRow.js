import { useLongPress } from '../ui/useLongPress'

/**
 * 파일 행(일반 FileCard·잠긴 LockedFileCard, PC·모바일 공통) 눌림 처리:
 * 길게 누르기 → 선택 모드, 행 클릭 → 선택 토글, 행 안 버튼 클릭은 선택으로 보지 않는다.
 * 버튼에서 온 클릭인지는 버튼 안 요소가 다시 그려져 떼어져도 알 수 있게 캡처 단계에서 미리 기록한다.
 *
 * options.selectable: 이 행을 고를 수 있는가 (getter, 기본 항상)
 * options.idleModifier: true 면 모바일 평소(선택 모드 아님)에 Ctrl/⌘/Shift+클릭으로 선택 모드로 들어가고 그 외 클릭은 무시 (일반 파일 행)
 */
const ACTION_SEL = 'button, a, input, textarea, select, [role="menu"], [role="dialog"]'

export function useFileRow(props, emit, { selectable = () => true, idleModifier = false } = {}) {
  const press = useLongPress(() => { if (props.mobile && !props.selectMode) emit('long-press', props.file) })
  let clickFromAction = false
  function markActionClick(event) {
    clickFromAction = !!(event.target.closest && event.target.closest(ACTION_SEL))
  }
  function isFromAction(event) {
    return clickFromAction || !!(event.target.closest && event.target.closest(ACTION_SEL))
  }
  function onRowKey(event) {
    if (!(props.mobile && props.selectMode && selectable()) || event.target !== event.currentTarget) return
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      emit('toggle-selection', props.file)
    }
  }
  function onRowClick(event) {
    if (props.mobile && press.swallowClick()) return
    if (idleModifier) {
      if (props.mobile && !props.selectMode) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) emit('long-press', props.file, event)
        return
      }
      if (!(props.mobile && props.selectMode) && isFromAction(event)) return
      emit('toggle-selection', props.file, event)
      return
    }
    if (!selectable()) return
    if (!(props.mobile && props.selectMode) && isFromAction(event)) return
    emit('toggle-selection', props.file)
  }
  return { press, markActionClick, isFromAction, onRowKey, onRowClick }
}
