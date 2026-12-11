import { computed, ref, markRaw } from 'vue'
import { defineStore } from 'pinia'
import { useFileManager } from '../composables/items/useFileManager'
import { useTextShare } from '../composables/items/useTextShare'
import { useRoomStore } from './room'

/**
 * 항목 저장소: 파일·텍스트 목록(useFileManager / useTextShare 인스턴스를 하나만 만들어 보관)과
 * 지금 방에서 보이는 목록·개수(머리줄 "텍스트 N개 · 파일 M개"의 N, M)를 한곳에서 계산한다.
 * 목록을 바꾸는 구현은 기존 composable 그대로다.
 */
export const useItemsStore = defineStore('items', () => {
  const room = useRoomStore()
  const fileManager = markRaw(useFileManager())
  const textShare = markRaw(useTextShare())
  /** 삭제 되돌리기 대기 중이라 화면에서만 숨긴 글 id */
  const hiddenTextIds = ref(new Set())
  const setHiddenTextIds = (ids) => { hiddenTextIds.value = new Set(ids || []) }

  /** 지금 방의 파일 */
  const visibleFiles = computed(() => fileManager.files.value.filter((f) => f.roomId === room.activeRoomId))
  /** 지금 방의 글 (되돌리기 대기 중인 것 제외). 보관 시간 같은 표시용 덧붙임은 화면(App)이 한다 */
  const visibleTextItems = computed(() => textShare.sharedTexts.value.filter((x) => x.roomId === room.activeRoomId && !hiddenTextIds.value.has(x.id)))
  const fileCount = computed(() => visibleFiles.value.length)
  const textCount = computed(() => visibleTextItems.value.length)
  /** 머리줄 개수 문구 재료 */
  const headerCounts = computed(() => ({ texts: textCount.value, files: fileCount.value }))

  return { fileManager, textShare, hiddenTextIds, setHiddenTextIds, visibleFiles, visibleTextItems, fileCount, textCount, headerCounts }
})
