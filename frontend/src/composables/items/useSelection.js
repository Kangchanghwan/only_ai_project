import { ref, computed, watch } from 'vue'
import { isPrivateScope } from '../room/useShareScope'

/**
 * 파일 선택 공통 상태·동작 (PC 카드 체크박스·모바일 선택 모드가 같이 쓴다):
 * 선택 목록, 개별/Shift 범위/폴더 묶음/전체 선택. 받기·삭제 같은 실제 동작은 선택 배열을 받아 부모가 낸다.
 * 화면 모양(PC 막대·모바일 SelectionBar)은 이 상태를 읽어 그리기만 한다.
 */
export function useSelection(props, getOrder = null) {
  const isPrivate = computed(() => isPrivateScope(props.scope))
  const selectedFiles = ref(new Set())

  // 같은 파일명이 다른 룸에 동시에 존재할 수 있으므로 roomId+name 복합 키로 선택을 추적한다
  // (useFileManager.js의 mergeAndSort와 동일한 dedup 키 규칙).
  function fileKey(file) {
    return `${file.roomId}::${file.name}`
  }

  // 방: 파일이 전부 방 키로 잠겨 있고 방의 모든 기기가 그 키를 가진다.
  // 그래서 잠긴 파일도 선택해서 한꺼번에 지우고 받을 수 있다(받기는 이 기기에서 풀어 ZIP으로). QR·복사·비우기는 공개 URL 기준이라 숨긴다

  // 그 밖의 범위에서 잠긴 파일은 선택(일괄 받기·QR·복사) 대상이 아니다. 비밀번호로 하나씩 푼다
  const selectableFiles = computed(() =>
    isPrivate.value ? props.files : props.files.filter(file => !file.locked)
  )

  // 선택된 파일 배열 (지금 목록에서 선택 가능한 파일만: 지워졌거나 범위가 바뀐 파일의 키는 세지 않는다)
  const selectedFilesArray = computed(() => {
    return selectableFiles.value.filter(file => selectedFiles.value.has(fileKey(file)))
  })

  // 선택된 파일 개수
  const selectedCount = computed(() => selectedFilesArray.value.length)

  // 목록에서 사라진 파일의 선택은 버린다(같은 이름이 다시 와도 선택된 채로 나타나지 않게)
  watch(selectableFiles, (list) => {
    if (selectedFiles.value.size === 0) return
    const alive = new Set(list.map(fileKey))
    let changed = false
    const next = new Set()
    for (const k of selectedFiles.value) {
      if (alive.has(k)) next.add(k)
      else changed = true
    }
    if (changed) selectedFiles.value = next
  })

  // 범위(탭)를 바꾸면 선택을 비운다
  watch(() => props.scope, () => {
    selectedFiles.value = new Set()
  })

  // 모든 파일이 선택되었는지 확인
  const allFilesSelected = computed(() => {
    return selectableFiles.value.length > 0 && selectedCount.value === selectableFiles.value.length
  })

  // 파일·텍스트 선택/해제. Shift+클릭은 "화면에 보이는 한 줄 목록"(파일·텍스트 섞인 순서) 기준 범위 선택이다.
  // 통합 키: 파일 'file:'+roomId::name, 텍스트 'text:'+id. getOrder(): 화면 순서의 통합 키 배열 (없으면 파일 → 텍스트 순)
  let anchorKey = null
  let lastToggleEvent = null
  const textKey = (text) => 'text:' + text.id
  const fileUKey = (file) => 'file:' + fileKey(file)
  function orderedKeys() {
    const given = typeof getOrder === 'function' ? getOrder() : null
    if (Array.isArray(given) && given.length) return given
    return [...selectableFiles.value.map(fileUKey), ...(props.texts || []).map(textKey)]
  }
  /** 범위 안에서 지금 선택할 수 있는 항목만 추가 (잠겨서 선택 못 하는 파일은 건너뛴다) */
  function addRange(keys) {
    const okFiles = new Set(selectableFiles.value.map(fileUKey))
    const textIds = new Set((props.texts || []).map(textKey))
    const nf = new Set(selectedFiles.value)
    const nt = new Set(selectedTexts.value)
    for (const k of keys) {
      if (k.startsWith('file:')) { if (okFiles.has(k)) nf.add(k.slice(5)) }
      else if (textIds.has(k)) nt.add(k.slice(5))
    }
    selectedFiles.value = nf
    selectedTexts.value = nt
  }
  /** @returns {boolean} 범위 선택으로 처리했으면 true */
  function tryRange(ukey, ev) {
    if (!(ev && ev.shiftKey && anchorKey && anchorKey !== ukey)) return false
    const keys = orderedKeys()
    const a = keys.indexOf(anchorKey)
    const b = keys.indexOf(ukey)
    if (a < 0 || b < 0) return false
    addRange(keys.slice(Math.min(a, b), Math.max(a, b) + 1))
    anchorKey = ukey
    return true
  }
  function toggleFileSelection(file, ev) {
    // 같은 클릭 이벤트가 겹쳐 두 번 처리돼도 한 번만 바꾼다
    if (ev && ev === lastToggleEvent) return
    if (ev) lastToggleEvent = ev
    const key = fileKey(file)
    if (tryRange(fileUKey(file), ev)) return
    anchorKey = fileUKey(file)
    if (selectedFiles.value.has(key)) {
      selectedFiles.value.delete(key)
    } else {
      selectedFiles.value.add(key)
    }
    // Set은 반응성을 위해 새 객체로 교체
    selectedFiles.value = new Set(selectedFiles.value)
  }

  // 폴더 테두리 제목: 그 테두리 안 파일 전체를 선택/해제 (기존 선택 Set 재사용)
  function frameSelectableKeys(frame) {
    const ok = new Set(selectableFiles.value.map(fileKey))
    return frame.items.map((it) => fileKey(it.file)).filter((k) => ok.has(k))
  }
  function isFrameAllSelected(frame) {
    const keys = frameSelectableKeys(frame)
    return keys.length > 0 && keys.every((k) => selectedFiles.value.has(k))
  }
  function toggleFrameSelection(frame) {
    const keys = frameSelectableKeys(frame)
    if (keys.length === 0) return
    const next = new Set(selectedFiles.value)
    if (keys.every((k) => next.has(k))) keys.forEach((k) => next.delete(k))
    else keys.forEach((k) => next.add(k))
    selectedFiles.value = next
  }

  // 전체 선택/해제
  function toggleSelectAll() {
    if (allFilesSelected.value) {
      // 전체 해제
      selectedFiles.value = new Set()
    } else {
      // 전체 선택
      selectedFiles.value = new Set(selectableFiles.value.map(fileKey))
    }
  }
  // ── 텍스트 행도 같이 고른다 (id 로 구분). 받기·QR·복사는 파일만, 삭제는 둘 다 ──
  const selectedTexts = ref(new Set())
  const selectedTextIds = computed(() => (props.texts || []).filter((x) => selectedTexts.value.has(x.id)).map((x) => x.id))
  const selectedTextCount = computed(() => selectedTextIds.value.length)
  const textTotal = computed(() => (props.texts || []).length)
  /** 파일 + 텍스트 합계 (선택 줄 "N개 선택"·전체 선택에 쓴다) */
  const selectedTotal = computed(() => selectedCount.value + selectedTextCount.value)
  const selectableTotal = computed(() => selectableFiles.value.length + textTotal.value)
  const everythingSelected = computed(() => selectableTotal.value > 0 && selectedTotal.value === selectableTotal.value)
  function toggleTextSelection(text, ev) {
    if (ev && ev === lastToggleEvent) return
    if (ev) lastToggleEvent = ev
    if (tryRange(textKey(text), ev)) return
    anchorKey = textKey(text)
    const next = new Set(selectedTexts.value)
    if (next.has(text.id)) next.delete(text.id)
    else next.add(text.id)
    selectedTexts.value = next
  }
  watch(() => (props.texts || []).map((x) => x.id).join('|'), () => {
    if (selectedTexts.value.size === 0) return
    const alive = new Set((props.texts || []).map((x) => x.id))
    const next = new Set([...selectedTexts.value].filter((id) => alive.has(id)))
    if (next.size !== selectedTexts.value.size) selectedTexts.value = next
  })
  watch(() => props.scope, () => { selectedTexts.value = new Set() })
  /** 파일·텍스트 모두 선택 / 모두 해제 */
  function toggleSelectEverything() {
    if (everythingSelected.value) {
      selectedFiles.value = new Set()
      selectedTexts.value = new Set()
    } else {
      selectedFiles.value = new Set(selectableFiles.value.map(fileKey))
      selectedTexts.value = new Set((props.texts || []).map((x) => x.id))
    }
  }
  return { selectedTexts, selectedTextIds, selectedTextCount, selectedTotal, selectableTotal, everythingSelected, toggleTextSelection, toggleSelectEverything, selectedFiles, isPrivate, fileKey, selectableFiles, selectedFilesArray, selectedCount, allFilesSelected, toggleFileSelection, isFrameAllSelected, toggleFrameSelection, toggleSelectAll }
}
