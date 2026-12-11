import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import BottomNav from './BottomNav.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })
const mountNav = (props) => mount(BottomNav, { props, global: { plugins: [i18n] } })

describe('하단 내비 배지', () => {
  it('공유 탭 아이콘: 전체 항목 수(텍스트+파일) 숫자 배지(99+ 상한), 0이면 없음', () => {
    expect(mountNav({ tab: 'share', itemCount: 12 }).get('[data-testid="nav-share-count"]').text()).toBe('12')
    expect(mountNav({ tab: 'share', itemCount: 150 }).get('[data-testid="nav-share-count"]').text()).toBe('99+')
    expect(mountNav({ tab: 'share', itemCount: 0 }).find('[data-testid="nav-share-count"]').exists()).toBe(false)
    expect(mountNav({ tab: 'rooms', itemCount: 4 }).get('[data-testid="nav-share-count"]').text()).toBe('4') // 다른 탭에서도 보인다
  })
  it('새 항목이 있으면 숫자 대신 코랄 점이 더 붙고(접근성 라벨에 개수), 없으면 점이 없다', () => {
    const w = mountNav({ tab: 'rooms', shareBadge: 3, itemCount: 8 })
    expect(w.get('[data-testid="nav-share-dot"]').classes()).toContain('bg-primary')
    expect(w.get('[data-testid="nav-share-count"]').text()).toBe('8') // 점이 있어도 숫자는 전체 개수
    expect(w.get('[data-testid="nav-share"]').attributes('aria-label')).toContain('새 항목 3개')
    expect(mountNav({ tab: 'rooms', shareBadge: 0, itemCount: 8 }).find('[data-testid="nav-share-dot"]').exists()).toBe(false)
  })
  it('방 탭은 점과 "새 소식 있음" 라벨, 설정 탭은 내 동물 아바타', () => {
    const w = mountNav({ tab: 'share', roomsDot: true, myIdentity: { adj: 1, animal: 2 } })
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(true)
    expect(w.get('[data-testid="nav-rooms"]').attributes('aria-label')).toContain('새 소식 있음')
    expect(w.find('[data-testid="nav-settings"] [data-testid="animal-avatar"]').exists()).toBe(true)
    expect(w.get('[data-testid="nav-settings"]').text()).toContain('설정')
  })
})
