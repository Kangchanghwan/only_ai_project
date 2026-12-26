/**
 * 방에 올리지 않은 이 기기의 파일을 편집기로 여는 입구(빈 화면 카드, ?edit= 링크)의 규칙.
 */
const DOC_ACCEPT = '.hwp,.hwpx,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.pdf,.txt,.md,.csv'
const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp'
const VIDEO_ACCEPT = '.mp4,.mov,.webm,.m4v,video/mp4,video/quicktime,video/webm'

/**
 * 이 기기에서 보일 도구 목록. 영상은 PC 전용이고, 폰의 문서는 글자만 고칠 수 있어 이름이 다르다.
 * 폰의 문서는 accept 를 비운다: 폰 파일 고르기 화면은 hwp 같은 확장자를 몰라서 고를 수 없게 흐려 버린다. 형식은 고른 뒤 확인한다.
 */
export function editStartTools(phone) {
  const tools = [
    { key: 'doc', label: phone ? 'editStart.docPhone' : 'editStart.doc', hint: 'editStart.docHint', accept: phone ? '' : DOC_ACCEPT },
    { key: 'photo', label: 'editStart.photo', hint: 'editStart.photoHint', accept: PHOTO_ACCEPT },
  ]
  if (!phone) tools.push({ key: 'video', label: 'editStart.video', hint: 'editStart.videoHint', accept: VIDEO_ACCEPT })
  return tools
}

/** ?edit=doc|photo|video → 도구 이름. 폰의 video 는 'video' 그대로 돌려주고 화면이 PC 전용이라고 안내한다. 그 밖은 null */
export function parseEditStart(search) {
  const v = new URLSearchParams(search || '').get('edit')
  return v === 'doc' || v === 'photo' || v === 'video' ? v : null
}
