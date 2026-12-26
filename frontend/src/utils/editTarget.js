/**
 * "수정" 대상 판별과 수정본 이름 짓기.
 * 한글(hwp, hwpx)은 한글 편집기, 오피스(docx, xlsx, pptx, doc, xls, ppt, pdf)는 오피스 편집기, 글(txt, md, csv)은 미디어 편집기의 글 화면으로 간다. 대소문자는 무시한다.
 */
const HWP = new Set(['hwp', 'hwpx'])
const OFFICE = new Set(['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'pdf'])
const TEXT = new Set(['txt', 'md', 'csv'])

/** 파일 이름 → 'photo' | 'video' | null (사진·영상·사인 편집기 대상). gif 는 정지 이미지로 처리하면 움직임이 사라지므로 제외 */
export function mediaToolOf(name) {
  const e = extOf(name)
  return /^(jpe?g|png|webp)$/.test(e) ? 'photo' : /^(mp4|mov|webm|m4v)$/.test(e) ? 'video' : null
}

/** 폰에서 열 수 있는 media 도구 (영상은 PC 전용) */
export const MEDIA_PHONE_OK = { photo: true, video: false, sign: true }

/**
 * 이 기기에서 "수정"을 보일지: hwp/office 는 PC 와 폰 모두(폰은 편집기 주소에 device=phone 을 붙여 글자만 고치는 텍스트 모드로 연다),
 * 사진은 폰도, 영상은 PC 만
 */
export function canEditOn(name, isPhone) {
  const tool = mediaToolOf(name)
  return tool ? !isPhone || MEDIA_PHONE_OK[tool] : isEditableName(name)
}

export function extOf(name) {
  const m = /\.([^./\\]+)$/.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

/** 파일 이름 → 'hwp' | 'office' | 'text' | null */
export function editorKindOf(name) {
  const ext = extOf(name)
  if (HWP.has(ext)) return 'hwp'
  if (OFFICE.has(ext)) return 'office'
  if (TEXT.has(ext)) return 'text'
  return null
}

export function isEditableName(name) {
  return editorKindOf(name) !== null
}

/** 확장자를 뺀 이름 (확장자가 없으면 이름 그대로) */
export function baseNameOf(name) {
  const s = String(name || '')
  return extOf(s) ? s.replace(/\.[^./\\]+$/, '') : s
}

/** 서버(backend r2Service.sanitizeFileName)와 같은 규칙: 공백 → _, 모든 언어의 글자·숫자와 . _ - 만 남김 */
export function storedNameOf(name) {
  const s = String(name || '')
  const dot = s.lastIndexOf('.')
  const base = dot > 0 ? s.slice(0, dot) : dot === 0 ? '' : s
  const ext = dot >= 0 ? s.slice(dot) : ''
  const clean = base.replace(/\s+/g, '_').replace(/[^\p{L}\p{M}\p{N}._-]/gu, '') || 'unnamed_file'
  return clean.slice(0, 255 - ext.length).replace(/[\uD800-\uDBFF]$/, '') + ext
}

/**
 * 덮어쓸 이름: 원래 이름에 편집기가 돌려준 확장자(doc→docx 처럼 바뀔 수 있음)를 붙이고 서버 저장 규칙으로 정규화한다.
 * 확장자가 같으면 원래 파일과 같은 저장 이름이 되어 그 자리에 덮어쓴다.
 */
export function savedName(name, ext) {
  const useExt = String(ext || extOf(name) || '').replace(/^\./, '').toLowerCase()
  return storedNameOf(`${baseNameOf(name)}${useExt ? '.' + useExt : ''}`)
}

/** 이 기기에서 media 편집을 한 번이라도 열었는지 (⋯ 시트의 '새 기능' 배지는 그 뒤로 숨긴다) */
const SEEN_KEY = 'cs.mediaEditSeen'
export function mediaBadgeFor(name) {
  try { return !!mediaToolOf(name) && localStorage.getItem(SEEN_KEY) !== '1' } catch { return !!mediaToolOf(name) }
}
export function markMediaEditSeen() {
  try { localStorage.setItem(SEEN_KEY, '1') } catch { /* 저장소를 못 쓰면 배지만 계속 보인다 */ }
}
