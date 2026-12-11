import { ref, markRaw } from 'vue'
import { defineStore } from 'pinia'

/**
 * 앱 컨텍스트 저장소: App.vue 가 만든 서비스·처리 함수 묶음(ctx)을 화면 컨테이너(RoomScreen)가 직접 읽게 한다.
 * 그래서 App.vue 는 RoomScreen 에 props 를 하나씩 내려 주지 않는다. 값은 markRaw 로 감싸 Vue 가 다시 감시하지 않는다
 * (안의 ref·computed 는 그대로 반응형).
 */
export const useAppStore = defineStore('app', () => {
  const ctx = ref(null)
  function setContext(c) { ctx.value = markRaw(c) }
  return { ctx, setContext }
})
