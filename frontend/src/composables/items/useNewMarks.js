/**
 * 새 기능 버튼 오른쪽 위의 'N' 배지 기록.
 * 저장: localStorage 'cs-new-marks-v1' = { firstShownAt, seen: { folderMenu, autoSave, lockButton } }
 * 사라지는 조건: 그 기능을 한 번 쓰거나, 처음 N 을 보여 준 날부터 14일이 지나면.
 * 저장소가 막혀 있어도(사파리 비공개 등) 오류 없이 메모리로만 동작한다.
 * 두 컴포넌트가 모듈 싱글턴 상태를 함께 쓴다.
 */
import { ref } from 'vue'

export const NEW_MARKS_KEY = 'cs-new-marks-v1'
export const NEW_MARKS_TTL_MS = 14 * 24 * 60 * 60 * 1000

let clock = () => Date.now()

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(NEW_MARKS_KEY) || 'null')
    const seen = v && typeof v.seen === 'object' && v.seen ? v.seen : {}
    return {
      firstShownAt: Number.isFinite(v?.firstShownAt) ? v.firstShownAt : null,
      seen: { folderMenu: seen.folderMenu === true, autoSave: seen.autoSave === true, lockButton: seen.lockButton === true }
    }
  } catch {
    return { firstShownAt: null, seen: { folderMenu: false, autoSave: false, lockButton: false } }
  }
}

const state = ref(load())

function save() {
  try { localStorage.setItem(NEW_MARKS_KEY, JSON.stringify(state.value)) } catch { /* 무시 */ }
}

function expired() {
  const t = state.value.firstShownAt
  return t != null && clock() - t >= NEW_MARKS_TTL_MS
}

/** 테스트용: 시간 주입 / 저장소에서 다시 읽기 */
export function _setNewMarksClock(fn) { clock = fn || (() => Date.now()) }
export function _resetNewMarks() { state.value = load() }

export function useNewMarks() {
  /** key: 'folderMenu' | 'autoSave' | 'lockButton' */
  const isNew = (key) => !state.value.seen[key] && !expired()
  /** N 이 실제로 화면에 보일 때 호출: 처음이면 firstShownAt 기록 */
  const noteShown = (key) => {
    if (!isNew(key) || state.value.firstShownAt != null) return
    state.value.firstShownAt = clock()
    save()
  }
  const markSeen = (key) => {
    if (state.value.seen[key]) return
    state.value.seen[key] = true
    save()
  }
  return { isNew, noteShown, markSeen }
}
