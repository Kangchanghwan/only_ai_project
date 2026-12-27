import { useRoomViewStore } from '../stores/roomView'
// 구조 정리 전 기준선: 하단 배지. 세는 규칙(내 전송 제외)은 App.vue 메시지 처리에 있어 소스 규칙으로 함께 고정한다.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import i18n from '../i18n/index.js'
import MobileShell from '../components/mobile/MobileShell.vue'
import BottomNav from '../components/mobile/BottomNav.vue'
import { useUnreadStore, arrivalCount } from '../stores/unread'

beforeEach(() => sessionStorage.clear())

describe('기준선: 하단 배지', () => {
  it('세는 규칙(3단계: services/socketBridge.js → stores/unread.js): text-shared 1, file-uploaded 는 files.length, 내 전송·다른 종류는 0', () => {
    expect(arrivalCount({ type: 'text-shared', sender: { socketId: 'a' } }, 'me')).toBe(1)
    expect(arrivalCount({ type: 'file-uploaded', files: [1, 2, 3], sender: { socketId: 'a' } }, 'me')).toBe(3)
    expect(arrivalCount({ type: 'file-uploaded', sender: {} }, 'me')).toBe(1)
    expect(arrivalCount({ type: 'text-shared', sender: { socketId: 'me' } }, 'me')).toBe(0)
    expect(arrivalCount({ type: 'file-deleted' }, 'me')).toBe(0)
    expect(readFileSync(resolve(process.cwd(), 'src/services/socketBridge.js'), 'utf8')).toContain('unread.bump(message.roomId, n)')
  })
  it('공유 탭 밖에서는 현재 방의 안 본 수가 공유 탭 배지로 보이고, 공유 탭을 열면 seen 을 내 0이 된다', async () => {
    const store = useUnreadStore()
    store.bump('r1', 3); store.bump('r2', 1)
    const w = (useRoomViewStore().setView({ navActiveRoomId: 'r1' }), mount(MobileShell, { global: { plugins: [i18n] }, attachTo: document.body }))
    // 시작 탭은 공유 탭: 이미 본 것으로 치고 0 으로 지운다
    expect(store.countFor('r1')).toBe(0)
    store.bump('r1', 3)
    await w.vm.$nextTick()
    expect(store.countFor('r1')).toBe(0) // 공유 탭을 보는 동안 온 것도 바로 본 것
    store.bump('r2', 0)
    expect(w.find('[data-testid="nav-share-dot"]').exists()).toBe(false)
    await w.get('[data-testid="nav-rooms"]').trigger('click')
    store.bump('r1', 3); await w.vm.$nextTick()
    expect(w.get('[data-testid="nav-share-dot"]').exists()).toBe(true) // 새 항목은 숫자 대신 코랄 점
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(false) // 방 탭을 보고 있으면 점 없음
    await w.get('[data-testid="nav-settings"]').trigger('click')
    expect(w.find('[data-testid="nav-rooms-dot"]').exists()).toBe(true) // 다른 방(r2)에 새 항목
    await w.get('[data-testid="nav-share"]').trigger('click')
    await w.vm.$nextTick()
    expect(store.countFor('r1')).toBe(0)
    // 방·설정 탭은 지연 로딩이다. 불러오기가 끝나기 전에 파일이 끝나면 워커가 닫히며 처리 안 된 오류가 난다(CI 간헐 실패)
    await flushPromises(); await vi.dynamicImportSettled()
    w.unmount()
  })
  it('BottomNav: 99+ 상한, 접근성 라벨에 개수', () => {
    const w = mount(BottomNav, { props: { tab: 'rooms', shareBadge: 120 }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="nav-share-count"]').exists()).toBe(false) // 전체 개수(itemCount)는 따로 받는다
    expect(w.get('[data-testid="nav-share-dot"]').exists()).toBe(true)
    expect(w.get('[data-testid="nav-share"]').attributes('aria-label')).toContain('새 항목 120개')
  })
})
