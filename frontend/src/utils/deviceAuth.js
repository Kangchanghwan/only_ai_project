/**
 * @file deviceAuth.js
 * @description 서버에 접속할 때 보내는 것들: 저장된 정체성, 브라우저 ID, 기기 힌트.
 *              전체 프로그램보다 먼저 받는 작은 파일(earlyEntry.js)에 들어가므로 그림·번역을 불러오지 않는다.
 */
import { isValidIdentity } from './identityName.js'

// === 저장된 정체성 (30일) ===

const STORAGE_KEY = 'clipboard-identity'
const STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** 서버가 할당해 준 {adj, animal}을 30일간 저장한다 (접미 번호는 저장하지 않는다) */
export function saveIdentity(identity, now = Date.now()) {
  if (!isValidIdentity(identity)) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ adj: identity.adj, animal: identity.animal, savedAt: now }))
  } catch { /* 저장소 접근이 막힌 환경은 무시 */ }
}

/** 저장된 정체성. 없거나 만료/손상이면 null */
export function loadIdentity(now = Date.now()) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!isValidIdentity(parsed) || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > STORAGE_TTL_MS) return null
    return { adj: parsed.adj, animal: parsed.animal }
  } catch {
    return null
  }
}

// === 브라우저(기기) ID ===

const DEVICE_ID_KEY = 'clipboard-device-id'
let memoryDeviceId = null

function randomId() {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID() } catch { /* 폴백 */ }
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
}

/**
 * 이 브라우저(프로필) 고유의 무작위 ID. localStorage에 한 번만 만들어 두고 모든 탭이 같은 값을 쓴다.
 * 서버가 같은 브라우저의 탭끼리 같은 이름을 주는 데만 쓰며, 사용자 식별 정보(지문)는 쓰지 않는다.
 */
export function getDeviceId() {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY)
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved
    const id = randomId()
    localStorage.setItem(DEVICE_ID_KEY, id)
    return id
  } catch {
    // 저장소를 못 쓰는 환경: 이 페이지 로드 동안만 유지
    return (memoryDeviceId ??= randomId())
  }
}

// === 접속 시 힌트 ===

/**
 * 서버로 보낼 기기 힌트: 안드로이드 기종(model), iPad 판별용 터치 지점 수.
 * UA-CH는 일부 브라우저에서만 되므로 실패/시간 초과는 조용히 건너뛴다.
 */
export async function collectClientHints(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const hints = {}
  if (typeof nav.maxTouchPoints === 'number') hints.maxTouchPoints = nav.maxTouchPoints
  try {
    if (nav.userAgentData?.getHighEntropyValues) {
      const values = await Promise.race([
        nav.userAgentData.getHighEntropyValues(['model']),
        new Promise((resolve) => setTimeout(() => resolve(null), 800))
      ])
      if (values?.model) hints.model = String(values.model).slice(0, 40)
    }
  } catch { /* 힌트 없이 진행 */ }
  return hints
}
