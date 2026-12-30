import { ref } from 'vue'
import { draftAfterSent } from '../../utils/sentDraft'

/** 보내기 입력(Composer·EmptyState 공통): 같은 share-text 이벤트와 done(ok) 규약. 성공 시에만 입력을 비운다 (실패한 뒤 '다시 시도'로 성공하면 done이 한 번 더 온다) */
export function useSendDraft({ draft, isDisabled, send, onSent }) {
  const sending = ref(false)
  function submit() {
    const content = draft.value.trim()
    if (!content || sending.value || isDisabled()) return
    sending.value = true
    let sent = false
    const done = (ok) => {
      if (sent) return
      sent = ok
      sending.value = false
      if (ok) { draft.value = draftAfterSent(draft.value, content); onSent?.() }
    }
    send({ content, done })
  }
  return { sending, submit }
}
