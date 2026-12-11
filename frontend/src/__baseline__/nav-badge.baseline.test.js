// 구조 정리 전 기준선: 하단 배지. 세는 규칙(내 전송 제외)은 App.vue 메시지 처리에 있어 소스 규칙으로 함께 고정한다.
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import i18n from '../i18n/index.js'
import MobileShell from '../components/mobile/MobileShell.vue'
import BottomNav from '../components/mobile/BottomNav.vue'
import { useNavUnread } from '../composables/useNavUnread.js'

beforeEach(() => sessionStorage.clear())

describe('기준선: 하단 배지', () => {
  it('useNavUnread: 방별로 늘고, 지우면 0(키 삭제)', () => {
    const u = useNavUnread()
    u.bump('r1'); u.bump('r1', 2)
    expect(u.counts.r1).toBe(3)
    u.clear('r1')
    expect(u.counts.r1).toBeUndefined()
  })
  it('App.vue 는 text-shared / file-uploaded 만, 보낸 기기가 나(socketId 같음)가 아닐 때만 센다 (소스 규칙)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
    expect(src).toMatch(/message\.type === 'text-shared' \|\| message\.type === 'file-uploaded'\) && !\(message\.sender\?\.socketId && message\.sender\.socketId === socket\.mySocketId\?\.value\)/)
    expect(src).toContain('navUnread.bump(message.roomId')
  })
  it('공유 탭 밖에서는 현재 방의 안 본 수가 공유 탭 배지로 보이고, 공유 탭을 열면 seen 을 내 0이 된다', async () => {
    const w = mount(MobileShell, { props: { unread: { r1: 3, r2: 1 }, navActiveRoomId: 'r1' }, global: { plugins: [i18n] }, attachTo: document.body })
    // 시작 탭은 공유 탭: 이미 본 것으로 치고 seen 을 낸다
    expect(w.emitted('seen')?.[0]).toEqual(['r1'])
    expect(w.find('[data-testid="nav-share-badge"]').exists()).toBe(false)
    await w.get('[data-testid="nav-rooms"]').trigger('click')
    expect(w.get('[data-testid="nav-share-badge"]').text()).toBe('3')
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(false) // 방 탭을 보고 있으면 점 없음
    await w.get('[data-testid="nav-settings"]').trigger('click')
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(true) // 다른 방(r2)에 새 항목
    const before = w.emitted('seen').length
    await w.get('[data-testid="nav-share"]').trigger('click')
    expect(w.emitted('seen').length).toBeGreaterThan(before)
    w.unmount()
  })
  it('BottomNav: 99+ 상한, 접근성 라벨에 개수', () => {
    const w = mount(BottomNav, { props: { tab: 'rooms', shareBadge: 120 }, global: { plugins: [i18n] } })
    expect(w.get('[data-testid="nav-share-badge"]').text()).toBe('99+')
    expect(w.get('[data-testid="nav-share"]').attributes('aria-label')).toContain('새 항목 120개')
  })
})
