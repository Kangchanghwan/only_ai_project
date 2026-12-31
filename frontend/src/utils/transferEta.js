/** 처음 재기 시작한 뒤 이만큼 지나고 이만큼 진행돼야 남은 시간을 말한다 (초반 값은 크게 흔들린다) */
const MIN_MS = 3000
const MIN_PCT = 2

/**
 * 진행률이 바뀔 때마다 부른다. 남은 초를 돌려주고, 아직 어림잡을 수 없으면 null.
 * 진행률이 뒤로 가면(다시 시도) 그때부터 새로 잰다. mark 는 부르는 쪽이 들고 있는 { t, p, last }
 */
export function nextEta(mark, percent, now = Date.now()) {
  if (!mark || percent < mark.last) return { mark: { t: now, p: percent, last: percent }, etaSec: null }
  mark.last = percent
  const dt = now - mark.t
  const dp = percent - mark.p
  if (dt < MIN_MS || dp < MIN_PCT || percent >= 100) return { mark, etaSec: null }
  return { mark, etaSec: Math.ceil(((100 - percent) * dt) / dp / 1000) }
}

/** 90 → "2분", 25 → "30초" (화면 언어의 단위 이름으로). 매번 바뀌어 읽기 어렵지 않게 올림한다 */
export function etaLabel(sec, locale) {
  const [unit, n] = sec >= 3600 ? ['hour', Math.ceil(sec / 3600)] : sec > 50 ? ['minute', Math.ceil(sec / 60)] : ['second', Math.ceil(sec / 10) * 10]
  try {
    return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(n)
  } catch {
    return new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: 'long' }).format(n)
  }
}
