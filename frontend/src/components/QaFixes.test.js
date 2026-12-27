import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref, nextTick, defineComponent, h } from 'vue'
import { readFileSync, readdirSync } from 'node:fs'
import i18n from '../i18n/index.js'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'
import DeviceListRow from './mobile/DeviceListRow.vue'
import DevicesSheet from './mobile/DevicesSheet.vue'
import SelectionBar from './mobile/SelectionBar.vue'
import MobileShell from './mobile/MobileShell.vue'
import PrivateRoomStrip from './room/PrivateRoomStrip.vue'
import HelpModal from './sheets/HelpModal.vue'
import SenderLabel from './devices/SenderLabel.vue'
import FileCard from './items/FileCard.vue'
import { useShareScope } from '../composables/room/useShareScope'
import { useLockState } from '../composables/items/useLockState'

const dev = { socketId: 's1', identity: { adj: 0, animal: 1, suffix: 1 }, deviceLabel: 'mac', browser: 'Chrome' }
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
// 4단계: App.vue 의 처리 코드는 composables/app/ 구간으로 옮겨져 있어 App.vue 와 구간 파일을 함께 본다
const readApp = () => [read('../App.vue'), ...readdirSync(process.cwd() + '/src/composables/app').map((f) => read('../composables/app/' + f))].join('\n')

describe('QA 1: 라이트 테마에서 선택 표시가 보인다 (테마 토큰)', () => {
  it('선택 바는 머리줄 표면 + 전경색 글자 + 2px 전경색 아래 줄 (흰색 고정 아님)', () => {
    const w = mount(SelectionBar, { props: { count: 2 }, global: { plugins: [i18n] } })
    const cls = w.get('[data-testid="selection-bar"]').classes()
    expect(cls).toEqual(expect.arrayContaining(['bg-surface', 'text-ink', 'border-t-2', 'border-ink']))
    expect(cls).not.toContain('text-white')
    expect(cls).not.toContain('border-white')
  })
  it('체크 칸과 행 테두리가 토큰을 쓴다', () => {
    for (const f of ['FileCard.vue', 'LockedFileCard.vue']) {
      const src = read('./items/' + f)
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
    // 줄은 제자리에서 "확인 기다리는 중"만, 확인 블록은 시트 맨 위에 고정(아래 DevicesSheet 테스트)
    expect(w.find('[data-testid="pair-pending-panel"]').exists()).toBe(false)
    expect(w.get('[data-testid="chip-waiting"]').text()).toBe('확인 기다리는 중')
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
    for (const bad of ['끌어다', '＋ 방 추가', 'Ctrl']) expect(text).not.toContain(bad)
    expect(text).toContain('붙여넣기')
    expect(text).toContain("'방' 탭")
    expect(text).toContain('파일 선택')
    mo.unmount()
  })
})

describe('QA 7: 행 메타는 한 줄 고정, 이름만 말줄임', () => {
  it('텍스트·파일·잠금 행 메타 줄이 nowrap이고 보낸 사람 이름만 truncate(나간 기기 글자 없음)', () => {
    for (const f of ['./items/TextItemRow.vue', './items/FileCard.vue', './items/LockedFileCard.vue']) {
      expect(read(f)).toMatch(/file-meta flex flex-nowrap[^"]*whitespace-nowrap/)
    }
    const w = mount(SenderLabel, { props: { sender: { identity: { adj: 0, animal: 1, suffix: 1 } } }, global: { plugins: [i18n] } })
    expect(w.find('span.truncate').exists()).toBe(true)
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
    // 지연 로딩한 방 탭 불러오기가 끝난 뒤 정리한다 (끝나기 전에 파일이 끝나면 처리 안 된 오류)
    await flushPromises(); await vi.dynamicImportSettled()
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
    const src = readApp()
    expect(src.match(/lockState\.whenLockReady/g)?.length).toBeGreaterThanOrEqual(2)
  })
})

describe('QA 13: 초대 버튼 이름', () => {
  it('기기 창의 마지막 버튼은 "다른 기기 초대"', () => {
    const w = mount(DevicesSheet, { props: { open: true, devices: [] }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: null } }, attachTo: document.body })
    expect(document.body.textContent).toContain('다른 기기 초대')
    expect(document.body.textContent).not.toContain('휴대폰 초대')
    w.unmount()
  })
})

describe('1:1 확인 블록이 기기 목록 맨 위에 고정', () => {
  it('진행 중이면 목록 위(스크롤 밖)에 그림+같아요/아니에요, 줄은 제자리', async () => {
    const ctx = { states: ref({ s7: { state: 'pending', sessionId: 'x', expiresAt: Date.now() + 9000, sas: [1, 2, 3, 4], confirmed: false } }), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() }
    const devs = Array.from({ length: 35 }, (_, i) => ({ socketId: 's' + i, identity: { adj: 0, animal: i % 20, suffix: i }, deviceLabel: 'mac', browser: 'Chrome' }))
    const w = mount(DevicesSheet, { props: { open: true, devices: devs }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx } }, attachTo: document.body })
    const pin = w.get('[data-testid="pair-pinned"]')
    expect(pin.text()).toContain('연결 중')
    expect(pin.text()).toContain('상대 화면의 그림과 같나요?')
    expect(w.get('[data-testid="devices-list"]').element.contains(pin.element)).toBe(false)
    await pin.get('[data-testid="pair-not-same"]').trigger('click')
    expect(ctx.cancel).toHaveBeenCalledWith('x')
    expect(w.findAll('[data-testid="chip-waiting"]')).toHaveLength(1)
    w.unmount()
  })
})

describe('모바일 도움말 소개 글에도 PC 표현이 없다', () => {
  it('끌어다 / ＋ 방 추가 / Ctrl 없음', async () => {
    const { default: LandingContent } = await import('../layouts/LandingContent.vue')
    const w = mount(LandingContent, { props: { mobile: true }, global: { plugins: [i18n] } })
    for (const bad of ['끌어다', '＋ 방 추가', 'Ctrl']) expect(w.text()).not.toContain(bad)
    w.unmount()
  })
})

describe('파일 ⋯ 시트: 포커스·Esc', () => {
  const file = { name: 'a.pdf', url: 'https://x/a.pdf', roomId: 'r', size: 10, type: 'application/pdf', created: Date.now() }
  it('열면 첫 항목에 포커스, Esc로 닫고 ⋯ 버튼으로 포커스 복귀', async () => {
    const w = mount(FileCard, { props: { file }, global: { plugins: [i18n] }, attachTo: document.body })
    const more = w.get('.more-btn')
    more.element.focus()
    await more.trigger('click')
    await nextTick(); await nextTick()
    const sheet = document.querySelector('.file-actions-sheet')
    expect(sheet).not.toBeNull()
    expect(sheet.contains(document.activeElement)).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick(); await nextTick(); await nextTick()
    expect(document.querySelector('.file-actions-sheet')).toBeNull()
    expect(document.activeElement).toBe(more.element)
    w.unmount()
  })
  it('바깥(배경) 클릭으로 닫힌다', async () => {
    const w = mount(FileCard, { props: { file }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.get('.more-btn').trigger('click')
    await nextTick()
    document.querySelector('.file-actions-sheet').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick(); await nextTick()
    expect(document.querySelector('.file-actions-sheet')).toBeNull()
    w.unmount()
  })
})

describe('잠금 꺼짐 안내는 켜진 채 새로고침했을 때만', () => {
  it('켬 → 새로고침: 안내, 켬 → 끔 → 새로고침: 없음, 안내 본 뒤 다시 새로고침: 없음', async () => {
    const load = async () => { vi.resetModules(); const { createPinia, setActivePinia } = await import('pinia'); setActivePinia(createPinia()); return (await import('../composables/items/useLockState.js')).useLockState() }
    sessionStorage.clear()
    let ls = await load()
    await ls.setLock('ip', 'abcd', { iterations: 1000 })
    expect(sessionStorage.getItem('lock-was-on:ip')).toBe('1')
    ls = await load()
    expect(ls.lapsed.ip).toBe(true)
    ls = await load()
    expect(ls.lapsed.ip).toBe(false)
    await ls.setLock('ip', 'abcd', { iterations: 1000 })
    ls.clearLock('ip')
    expect(sessionStorage.getItem('lock-was-on:ip')).toBeNull()
    ls = await load()
    expect(ls.lapsed.ip).toBe(false)
  })
})

describe('썸네일: 읽혔어도 빈 이미지면 아이콘', () => {
  const file = { name: 'a.jpg', url: 'https://x/a.jpg', roomId: 'r', size: 1000, type: 'image/jpeg', created: Date.now() }
  it('로드 전에는 아이콘, naturalWidth 0이면 실패로 처리(원본 폴백 뒤에도 0이면 아이콘만)', async () => {
    const w = mount(FileCard, { props: { file }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="file-type-icon"]').exists()).toBe(true)
    const img = w.get('img')
    Object.defineProperty(img.element, 'naturalWidth', { value: 0 })
    await img.trigger('load') // 썸네일: 빈 이미지 → 원본으로
    expect(w.get('img').attributes('src')).toBe(file.url)
    Object.defineProperty(w.get('img').element, 'naturalWidth', { value: 0 })
    await w.get('img').trigger('load')
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('[data-testid="file-type-icon"]').exists()).toBe(true)
  })
  it('정상 로드 후에는 이미지가 아이콘을 대신한다', async () => {
    const w = mount(FileCard, { props: { file }, global: { plugins: [i18n] } })
    const img = w.get('img')
    Object.defineProperty(img.element, 'naturalWidth', { value: 40 })
    await img.trigger('load')
    expect(w.find('[data-testid="file-type-icon"]').exists()).toBe(false)
  })
})

describe('전체 삭제·선택 삭제 확인 문구', () => {
  it('App이 잠긴 파일 수를 반영한다 (소스 확인)', () => {
    const src = readApp()
    expect(src).toContain('mobile.confirmClearBodyLocked')
    expect(src).toContain('mobile.clearNothing')
    expect(src).toContain('mobile.clearDoneLocked')
    expect(src).toContain('mobile.lockedFilesCount')
  })
  it('문구가 ko/en에 있고 해시 대신 잠긴 파일로 부른다', async () => {
    const ko = (await import('../i18n/locales/ko.json')).default.mobile
    const en = (await import('../i18n/locales/en.json')).default.mobile
    expect(ko.confirmClearBodyLocked).toBe('공개 파일 {n}개를 지워요. 잠긴 파일 {m}개는 남아요(비밀번호를 아는 사람만 지울 수 있어요).')
    expect(ko.clearDone).toBe('파일 {n}개를 지웠어요')
    expect(ko.clearDoneLocked).toContain('잠긴 파일 {m}개는 남았어요')
    expect(ko.confirmDeleteBodyList).toContain('{list}')
    for (const k of ['confirmClearBodyLocked', 'clearDone', 'clearDoneLocked', 'clearNothing', 'lockedFilesCount', 'confirmDeleteBodyList']) expect(en[k]).toBeTruthy()
  })
})

describe('선택 삭제 확인 이름 (그룹 방 포함)', () => {
  it('풀린 잠긴/그룹 방 파일은 실제 이름, 안 풀렸으면 잠긴 파일(해시 금지)', async () => {
    const { deleteConfirmNames } = await import('../utils/deleteConfirmNames.js')
    const hash = '2071f29c' + 'a'.repeat(40) + 'b2'
    const nameFor = (room, id) => (id === 'h1' ? '비밀문서.pdf' : null)
    const r = deleteConfirmNames([
      { roomId: 'prv-g-x', name: 'h1', locked: true },
      { roomId: 'prv-g-x', name: hash, locked: true },
      { roomId: 'prv-g-x', name: 'zzz', locked: true },
      { roomId: 'ip', name: '회의록.docx' }
    ], nameFor)
    expect(r.known).toEqual(['비밀문서.pdf', '회의록.docx'])
    expect(r.unknown).toBe(2)
    expect(r.known.join()).not.toContain('2071f29c')
  })
})
