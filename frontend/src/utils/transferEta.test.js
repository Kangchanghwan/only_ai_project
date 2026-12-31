import { describe, it, expect } from 'vitest'
import { nextEta, etaLabel } from './transferEta'

describe('남은 시간', () => {
  it('3초·2% 전에는 말하지 않고, 그 뒤 지금까지의 속도로 어림잡는다', () => {
    let r = nextEta(null, 0, 0)
    expect(r.etaSec).toBeNull()
    r = nextEta(r.mark, 10, 1000)
    expect(r.etaSec).toBeNull()
    r = nextEta(r.mark, 20, 10000)
    expect(r.etaSec).toBe(40)
    expect(nextEta(r.mark, 100, 20000).etaSec).toBeNull()
  })
  it('진행률이 뒤로 가면 다시 잰다', () => {
    let r = nextEta(null, 0, 0)
    r = nextEta(r.mark, 50, 10000)
    r = nextEta(r.mark, 5, 11000)
    expect(r.etaSec).toBeNull()
    expect(nextEta(r.mark, 15, 21000).etaSec).toBe(85)
  })
  it('화면 언어의 단위로 쓴다', () => {
    expect(etaLabel(90, 'ko')).toBe('2분')
    expect(etaLabel(25, 'ko')).toBe('30초')
    expect(etaLabel(55, 'en')).toBe('1 minute')
    expect(etaLabel(4000, 'en')).toBe('2 hours')
  })
})
