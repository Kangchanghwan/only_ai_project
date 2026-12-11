import { computed, ref, watch, inject, onBeforeUnmount } from 'vue'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { useSharedNow } from '../ui/useSharedNow'
import { sasImages } from '../../utils/sasImages'
import { isValidIdentity, identityName } from '../../utils/identity'

/**
 * 기기 목록(PC 패널·모바일 시트)이 함께 쓰는 데이터·동작.
 * 화면은 PC/모바일 컨테이너·행 마크업만 다르다.
 */

/** 다시 뽑기 쿨다운: 남은 시간 동안 true. tickMs 는 갱신 주기(PC 250, 모바일 1000) */
export function useRerollCooldown(getAvailableAt, tickMs = 250) {
  const now = ref(Date.now())
  let timer = null
  const stop = () => { clearInterval(timer); timer = null }
  watch(getAvailableAt, (until) => {
    stop()
    now.value = Date.now()
    if (until > now.value) {
      timer = setInterval(() => {
        now.value = Date.now()
        if (now.value >= until) stop()
      }, tickMs)
    }
  }, { immediate: true })
  onBeforeUnmount(stop)
  return computed(() => getAvailableAt() > now.value)
}

/** 기기 표시 이름: 동물 정체성이 있으면 그 이름, 없으면(구버전) "브라우저 · OS" */
export function deviceDisplayName(device, t) {
  return isValidIdentity(device.identity) ? identityName(device.identity, t) : `${device.browser} · ${device.os}`
}

/** 한 기기 행의 1:1 연결 상태(진행 중·남은 초·그림·QR)와 그 시계 */
export function usePairRowState(getDevice) {
  const pair = inject(PAIR_CONTEXT_KEY, null)
  const st = computed(() => pair?.states?.value?.[getDevice().socketId] || null)
  const { now: tick, acquireNow } = useSharedNow()
  let release = null
  const pending = computed(() => !!pair && st.value?.state === 'pending')
  watch(pending, (on) => { release?.(); release = on ? acquireNow() : null }, { immediate: true })
  onBeforeUnmount(() => { release?.(); release = null })
  const seconds = computed(() => {
    const at = st.value?.expiresAt
    return at ? Math.max(0, Math.ceil((at - (tick?.value ?? Date.now())) / 1000)) : null
  })
  const images = computed(() => sasImages(st.value?.sas))
  const confirmed = computed(() => !!st.value?.confirmed)
  const viaQr = computed(() => !!st.value?.viaQr)
  return { pair, st, pending, seconds, images, confirmed, viaQr }
}
