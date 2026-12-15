import { ref, watch } from 'vue'

/**
 * 한 번이라도 참이 되면 계속 참인 값.
 * 시트처럼 처음 열릴 때 코드를 불러오고(defineAsyncComponent), 한 번 마운트한 뒤에는 닫힘 애니메이션을 위해 마운트를 유지할 때 쓴다.
 * @param {() => unknown} source
 */
export function useShownOnce(source) {
  const shown = ref(false)
  watch(source, (v) => { if (v) shown.value = true }, { immediate: true, flush: 'sync' })
  return shown
}
