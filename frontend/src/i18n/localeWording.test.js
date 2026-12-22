import { describe, it, expect } from 'vitest'
import en from './locales/en.json'
const mods = import.meta.glob('./locales/*.json', { eager: true })
const all = Object.entries(mods).map(([f, m]) => [f, m.default || m])

describe('안내 문구', () => {
  it('새 버전 알림이 en 외에는 번역돼 있다', () => {
    for (const [f, k] of all) if (!f.endsWith('/en.json')) expect(k.notification.appUpdated, f).not.toBe(en.notification.appUpdated)
  })
  it('도움말의 버튼 이름이 실제 버튼과 같고 없는 기능을 안내하지 않는다', () => {
    for (const [f, k] of all) {
      expect(k.help.connect4, f).toContain(k.mobile.enterCode)
      expect(k.help.connect5, f).toContain(k.mobile.pairOneToOne)
      expect(k.help.send3, f).toContain(k.mobile.send)
      expect(k.help.receive2, f).toContain(k.mobile.selBarGet)
      expect(k.code.enter, f).toBe(k.mobile.enterCode)
      expect(k.roster, f).toBeUndefined()
    }
  })
})
