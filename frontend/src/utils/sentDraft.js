/**
 * 보낸 뒤 입력란에 남길 글. 보낸 글만 지운다.
 * 연결을 기다리는 동안 이어서 쓴 글은 아직 보내지 않았으므로 남긴다.
 */
export function draftAfterSent(draft, sent) {
  return draft.trimStart().startsWith(sent) ? draft.trimStart().slice(sent.length).trimStart() : draft
}
