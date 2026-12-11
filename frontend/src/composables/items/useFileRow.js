import { useLongPress } from '../ui/useLongPress'

/**
 * 파일 행(일반 FileCard·잠긴 LockedFileCard, PC·모바일 공통) 눌림 처리:
 * 길게 누르기 → 선택 모드, 행 클릭 → 선택 토글, 행 안 버튼 클릭은 선택으로 보지 않는다.
 * 버튼에서 온 클릭인지는 버튼 안 요소가 다시 그려져 떼어져도 알 수 있게 캡처 단계에서 미리 기록한다.
 *
 * options.selectable: 이 행을 고를 수 있는가 (getter, 기본 항상)
 */
const ACTION_SEL = 'button, a, input, textarea, select, form, footer, [role="menu"], [role="dialog"], [data-testid="text-expanded"], [data-testid="text-menu"]'

export function useFileRow(props, emit, { selectable = () => true } = {}) {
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
    if (!selectable()) return
    // 평소에 행 본문을 누르면 선택 모드로 들어가며 그 항목이 선택된다. 선택 모드에서는 토글. 행 안 버튼(받기·복사·⋯)은 선택과 무관
    if (props.mobile && !props.selectMode) {
      if (isFromAction(event)) return
      emit('long-press', props.file, event)
      return
    }
    if (!(props.mobile && props.selectMode) && isFromAction(event)) return
    emit('toggle-selection', props.file, event)
  }
  return { press, markActionClick, isFromAction, onRowKey, onRowClick }
}
