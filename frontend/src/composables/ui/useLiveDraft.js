/**
 * 입력창(textarea)의 글자를 IME 조합 중에도 실시간으로 draft에 반영한다.
 * Vue의 v-model은 조합(composition) 중에는 값을 올리지 않아서, 삼성 키보드처럼 키보드가 닫힐 때까지 조합이 이어지면
 * 보내기 버튼이 계속 꺼져 있었다. 여기서는 input·compositionupdate마다 textarea의 현재 값을 그대로 draft에 넣는다.
 *
 * 조합 중에 보내기를 눌러 입력을 비우면, 키보드가 나중에 같은 글자를 다시 확정해 되살리는 일이 있다.
 * 그래서 "조합 중 전송" 표시를 해 두고 compositionend에서 입력을 한 번 더 비운다(이중 전송·잔상 방지).
 * @param {import('vue').Ref<string>} draft
 */
export function useLiveDraft(draft) {
  let composing = false
  let sentWhileComposing = false
  const sync = (e) => { draft.value = e.target.value }
  return {
    handlers: {
      onInput: sync,
      onCompositionstart() { composing = true; sentWhileComposing = false },
      onCompositionupdate: sync,
      onCompositionend(e) {
        composing = false
        if (sentWhileComposing) {
          sentWhileComposing = false
          e.target.value = ''
          draft.value = ''
        } else {
          sync(e)
        }
      }
    },
    /** 전송이 성공해 입력을 비운 직후 부른다 */
    markSent() { if (composing) sentWhileComposing = true },
    isComposing: () => composing
  }
}
