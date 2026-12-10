import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, nextTick, defineComponent, h } from 'vue'
import { readFileSync } from 'node:fs'
import i18n from '../i18n/index.js'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'
import DeviceListRow from './mobile/DeviceListRow.vue'
import DevicesSheet from './mobile/DevicesSheet.vue'
import SelectionBar from './mobile/SelectionBar.vue'
import MobileShell from './mobile/MobileShell.vue'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
import HelpModal from './HelpModal.vue'
import SenderLabel from './SenderLabel.vue'
import FileCard from './FileCard.vue'
import { useShareScope } from '../composables/useShareScope'
import { useLockState } from '../composables/useLockState'

const dev = { socketId: 's1', identity: { adj: 0, animal: 1, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome' }
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('QA 1: 라이트 테마에서 선택 표시가 보인다 (테마 토큰)', () => {
  it('선택 바는 머리줄 표면 + 전경색 글자 + 2px 전경색 아래 줄 (흰색 고정 아님)', () => {
    const w = mount(SelectionBar, { props: { count: 2 }, global: { plugins: [i18n] } })
    const cls = w.get('[data-testid="selection-bar"]').classes()
    expect(cls).toEqual(expect.arrayContaining(['bg-surface', 'text-ink', 'border-b-2', 'border-ink']))
    expect(cls).not.toContain('text-white')
    expect(cls).not.toContain('border-white')
  })
  it('체크 칸과 행 테두리가 토큰을 쓴다', () => {
    for (const f of ['FileCard.vue', 'LockedFileCard.vue']) {
      const src = read('./' + f)
      expect(src).toContain('bg-ink text-on-ink')
      expect(src).toContain('outline-2 outline-ink')
      expect(src).not.toMatch(/outline-white|bg-white text-\[#0B1F4D\]/)
    }
  })
})

describe('QA 2: 1:1 연결 요청 쪽이 그림 확인 화면을 본다', () => {
  it('상대가 수락해 그림이 오면 기기 줄 아래에 그림 확인 패널이 뜬다', () => {
    const ctx = { states: ref({ s1: { state: 'pending', sessionId: 'x', expiresAt: Date.now() + 9000, sas: [1, 2, 3, 4], confirmed: false } }), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() }
    const w = mount(DeviceListRow, { props: { device: dev }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx } } })
    expect(w.find('[data-testid="pair-pending-panel"]').exists()).toBe(true)
    expect(w.find('[data-testid="pair-same-inline"]').exists()).toBe(true)
    expect(w.find('[data-testid="chip-waiting"]').exists()).toBe(false)
  })
  it('수락 전(그림 없음)에는 기다리는 중 문구만', () => {
    const ctx = { states: ref({ s1: { state: 'pending', sessionId: 'x', expiresAt: Date.now() + 9000 } }), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() }
    const w = mount(DeviceListRow, { props: { device: dev }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx } } })
    expect(w.find('[data-testid="pair-pending-panel"]').exists()).toBe(false)
    expect(w.get('[data-testid="chip-waiting"]').text()).toBe('수락 기다리는 중')
  })
})

describe('QA 3: 시트가 열려도 알림은 숨지 않는다', () => {
  it('ms-sheet-open 규칙이 알림을 숨기지 않고 위로 올린다', () => {
    const src = read('./mobile/MobileShell.vue')
    expect(src).not.toMatch(/ms-sheet-open \.notification[^{]*\{[^}]*visibility:\s*hidden/)
    expect(src).toMatch(/ms-sheet-open \.notification\s*\{[^}]*z-index/)
  })
})

describe('QA 4: 방 나가기 확인', () => {
  it('Esc로 취소하고 포커스를 안으로 옮겼다가 돌려준다', async () => {
    const w = mount(PrivateRoomStrip, { props: { room: { roomId: 'prv-g-' + 'ab12'.repeat(6), name: '방', peer: null, status: 'online' }, memberCount: 2 }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.get('[data-testid="private-menu"]').trigger('click')
    const leaveBtn = w.get('[data-testid="private-leave"]')
    leaveBtn.element.focus()
    await leaveBtn.trigger('click')
    await nextTick(); await nextTick()
    expect(w.find('[data-testid="private-leave-confirm"]').exists()).toBe(true)
    expect(document.activeElement).toBe(w.get('[data-testid="private-leave-cancel"]').element)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick(); await nextTick()
    expect(w.find('[data-testid="private-leave-confirm"]').exists()).toBe(false)
    expect(document.activeElement).not.toBe(document.body)
    w.unmount()
  })
})

describe('QA 5: 썸네일 로드 실패', () => {
  it('원본까지 실패하면 대체 글자 없이 아이콘', async () => {
    const file = { name: 'a.jpg', url: 'https://x/a.jpg', roomId: 'r', size: 1000, type: 'image/jpeg', created: Date.now() }
    const w = mount(FileCard, { props: { file }, global: { plugins: [i18n], stubs: {} } })
    await w.get('img').trigger('error')
    await w.get('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
  })
})

describe('QA 6: 모바일 도움말', () => {
  it('모바일에서는 Ctrl+V·＋ 방·⋯ 메뉴 문구 대신 모바일 표현', () => {
    const pc = mount(HelpModal, { props: { isOpen: true }, global: { plugins: [i18n] }, attachTo: document.body })
    expect(document.body.textContent).toContain('Ctrl+V')
    pc.unmount()
    const mo = mount(HelpModal, { props: { isOpen: true, mobile: true }, global: { plugins: [i18n] }, attachTo: document.body })
    const text = document.body.textContent
    expect(text).not.toMatch(/Ctrl\+V|Ctrl\+Enter|'＋ 방'|알림: ⋯ 메뉴/)
    expect(text).toContain('붙여넣기')
    expect(text).toContain("'＋ 방 추가'")
    mo.unmount()
  })
})

describe('QA 7: 텍스트 메타 줄은 잘리지 않고 줄바꿈', () => {
  it('메타 줄이 flex-wrap이고 보낸 사람 라벨이 wrap', () => {
    const src = read('./TextItemRow.vue')
    expect(src).toMatch(/file-meta flex flex-wrap/)
    expect(src).not.toMatch(/file-meta flex flex-nowrap[^"]*truncate/)
    const w = mount(SenderLabel, { props: { sender: { identity: { adj: 0, animal: 1, suffix: 1 } }, wrap: true }, global: { plugins: [i18n] } })
    expect(w.find('span.truncate').exists()).toBe(false)
  })
})

describe('QA 9: 잠금을 켜면 [+] 메뉴가 닫힌다', () => {
  it('Composer: 잠금 켜짐으로 바뀌면 menuOpen=false', async () => {
    const { default: Composer } = await import('./mobile/Composer.vue')
    const ls = useLockState(); ls.resetLockState()
    const w = mount(Composer, { props: { scope: 'ip' }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.get('[data-testid="mobile-composer"] button[aria-haspopup="menu"]').trigger('click')
    expect(w.find('[data-testid="composer-menu"]').exists()).toBe(true)
    await ls.setLock('ip', 'abcd', { iterations: 1000 })
    await nextTick(); await nextTick()
    expect(w.find('[data-testid="composer-menu"]').exists()).toBe(false)
    ls.resetLockState(); w.unmount()
  })
})

describe('QA 10: 새로고침 후 보던 방 유지', () => {
  beforeEach(() => localStorage.clear())
  const ROOM = 'prv-g-' + 'cd34'.repeat(6)
  it('저장된 방이 살아 있으면 복원, 없으면 같은 네트워크', () => {
    const a = useShareScope({ isValid: () => true })
    a.setScope('prv:' + ROOM)
    expect(localStorage.getItem('share-scope-prv')).toBe(ROOM)
    expect(useShareScope({ isValid: () => true }).scope.value).toBe('prv:' + ROOM)
    expect(useShareScope({ isValid: () => false }).scope.value).toBe('ip')
  })
  it('ip/global을 고르면 저장된 방을 지운다', () => {
    const a = useShareScope({ isValid: () => true })
    a.setScope('prv:' + ROOM); a.setScope('global')
    expect(localStorage.getItem('share-scope-prv')).toBeNull()
  })
})

describe('QA 11: 방 탭 밖에서 방이 바뀌면 공유 탭', () => {
  it('scope prop이 바뀌면 공유 탭으로', async () => {
    const w = mount(MobileShell, { props: { scope: 'ip' }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.get('[data-testid="bottom-nav-rooms"], nav button:nth-child(2)').trigger('click')
    expect(w.get('[data-testid="tab-rooms"]').isVisible()).toBe(true)
    await w.setProps({ scope: 'prv:' + 'prv-g-' + 'ef56'.repeat(6) })
    expect(w.get('[data-testid="tab-share"]').isVisible()).toBe(true)
    w.unmount()
  })
})

describe('QA 12: 잠금 키 만드는 중에 보내면 평문으로 나가지 않는다', () => {
  it('whenLockReady는 키 만들기가 끝난 뒤에 true로 풀린다', async () => {
    const ls = useLockState(); ls.resetLockState()
    const p = ls.setLock('ip', 'abcd', { iterations: 1000 })
    expect(ls.busy.ip).toBe(true)
    expect(ls.getLock('ip')).toBeNull()
    const ready = ls.whenLockReady('ip')
    await p
    expect(await ready).toBe(true)
    expect(ls.getLock('ip')).not.toBeNull()
    ls.resetLockState()
  })
  it('키 만들기가 실패하면 false (보내지 않는다)', async () => {
    const ls = useLockState(); ls.resetLockState()
    const p = ls.setLock('ip', 'abcd', { iterations: -1 }).catch(() => {})
    const ready = ls.whenLockReady('ip')
    await p
    expect(await ready).toBe(false)
  })
  it('App의 텍스트·파일 보내기가 busy면 기다린다', () => {
    const src = read('../App.vue')
    expect(src.match(/lockState\.whenLockReady/g)?.length).toBeGreaterThanOrEqual(2)
  })
})

describe('QA 13: 초대 버튼 이름', () => {
  it('기기 창의 마지막 버튼은 "초대하기"', () => {
    const w = mount(DevicesSheet, { props: { open: true, devices: [] }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: null } }, attachTo: document.body })
    expect(document.body.textContent).toContain('초대하기')
    expect(document.body.textContent).not.toContain('휴대폰 초대')
    w.unmount()
  })
})
