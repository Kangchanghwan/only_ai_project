/** "PDF로 변환" 대상 판별과 결과 이름 짓기. */
import { extOf, baseNameOf, editorKindOf, mediaToolOf, storedNameOf } from './editTarget.js'

const CONVERTIBLE = new Set(['hwp', 'hwpx', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'jpg', 'jpeg', 'png', 'webp'])

/** pdf 가 아니고 변환 가능한 문서·사진이면 true (대소문자 무시) */
export function canConvertToPdf(name) {
  return CONVERTIBLE.has(extOf(name))
}

/** 편집기 종류: 'hwp' | 'office' | 'media'(사진) | null */
export function convertKindOf(name) {
  if (!canConvertToPdf(name)) return null
  return mediaToolOf(name) ? 'media' : editorKindOf(name)
}

/** 원본 확장자만 .pdf 로 바꾼 이름. 같은 이름(서버 저장 규칙 기준)이 이미 있으면 " (1)", " (2)" 를 붙인다 */
export function pdfNameFor(name, takenNames = []) {
  const base = baseNameOf(name) || 'file'
  const taken = new Set(Array.from(takenNames, (n) => storedNameOf(n).toLowerCase()))
  let out = `${base}.pdf`
  for (let n = 1; taken.has(storedNameOf(out).toLowerCase()); n++) out = `${base} (${n}).pdf`
  return out
}
