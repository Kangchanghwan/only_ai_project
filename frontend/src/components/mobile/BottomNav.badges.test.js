import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import BottomNav from './BottomNav.vue'
import { useNavUnread } from '../../composables/useNavUnread'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })
const mountNav = (props) => mount(BottomNav, { props, global: { plugins: [i18n] } })

describe('하단 내비 배지', () => {
  it('공유 탭 배지(99+ 상한)와 접근성 라벨에 개수가 들어간다', () => {
    const w = mountNav({ tab: 'rooms', shareBadge: 3 })
    expect(w.get('[data-testid="nav-share-badge"]').text()).toBe('3')
    expect(w.get('[data-testid="nav-share"]').attributes('aria-label')).toContain('새 항목 3개')
    expect(mountNav({ tab: 'rooms', shareBadge: 150 }).get('[data-testid="nav-share-badge"]').text()).toBe('99+')
    expect(mountNav({ tab: 'rooms', shareBadge: 0 }).find('[data-testid="nav-share-badge"]').exists()).toBe(false)
  })
  it('방 탭은 점과 "새 소식 있음" 라벨, 설정 탭은 내 동물 아바타', () => {
    const w = mountNav({ tab: 'share', roomsDot: true, myIdentity: { adj: 1, animal: 2 } })
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(true)
    expect(w.get('[data-testid="nav-rooms"]').attributes('aria-label')).toContain('새 소식 있음')
    expect(w.find('[data-testid="nav-settings"] [data-testid="animal-avatar"]').exists()).toBe(true)
    expect(w.get('[data-testid="nav-settings"]').text()).toContain('설정')
  })
  it('useNavUnread: 방별로 세고 지우면 사라진다', () => {
    sessionStorage.clear()
    const u = useNavUnread()
    u.bump('r1', 2); u.bump('r1'); u.bump('r2')
    expect(u.counts.r1).toBe(3)
    u.clear('r1')
    expect(u.counts.r1).toBeUndefined()
    expect(u.counts.r2).toBe(1)
  })
})
