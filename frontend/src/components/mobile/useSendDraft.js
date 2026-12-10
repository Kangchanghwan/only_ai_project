import { ref } from 'vue'

/** 보내기 입력(Composer·EmptyState 공통): 같은 share-text 이벤트와 done(ok) 규약. 성공 시에만 입력을 비운다 */
export function useSendDraft({ draft, isDisabled, send, onSent }) {
  const sending = ref(false)
  function submit() {
    const content = draft.value.trim()
    if (!content || sending.value || isDisabled()) return
    sending.value = true
    let settled = false
    const done = (ok) => {
      if (settled) return
      settled = true
      sending.value = false
      if (ok) { draft.value = ''; onSent?.() }
    }
    send({ content, done })
  }
  return { sending, submit }
}
