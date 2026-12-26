import { computed, onBeforeUnmount } from 'vue'
import { useSharedNow } from './useSharedNow'
import { formatUploadTime } from '../../utils/fileUtils'

const { now, acquireNow } = useSharedNow()
/** 공용 시계는 1초마다 돌지만 "N분 전"은 15초마다만 다시 계산한다 */
const slot = computed(() => Math.floor(now.value / 15000))

/** 가만히 두어도 바뀌는 "N분 전" 표시. 컴포넌트가 사라지면 시계도 놓는다 */
export function useRelativeTime(getTimestamp) {
  onBeforeUnmount(acquireNow())
  return computed(() => {
    void slot.value
    return formatUploadTime(getTimestamp())
  })
}
