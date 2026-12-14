import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from '../room/RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'
import '../sheets/HelpModal.vue' // 지연 불러오기(defineAsyncComponent)가 테스트에서 바로 풀리도록 미리 불러 둔다
// 이 테스트는 소개·FAQ가 도움말 창 DOM에 있는지(검색 로봇 기준)를 본다: 로봇처럼 바로 마운트한다
vi.mock('../../utils/helpMount', () => ({ shouldMountHelpEagerly: () => true }))

const stubs = {
  AppFooter: true, LandingContent: { template: '<h2 data-testid="landing-content">PC와 스마트폰 사이</h2>' },
  TransferProgress: true, FileGallery: true
}
const base = { files: [], texts: [], scope: 'ip', mySocketId: 'me', myIdentity: { adj: 0, animal: 0 }, ipRoomDevices: [], globalRoomDevices: [] }
afterEach(() => vi.unstubAllGlobals())

describe('모바일 빈 피드', () => {
  it('빈 상태 안내·두 버튼을 보이고, 소개(landing)는 피드 밖 도움말 창 DOM에 남는다', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    expect(document.querySelector('[data-testid="mobile-shell"]')).not.toBeNull()
    const empty = document.querySelector('[data-testid="mobile-empty"]')
    expect(empty).not.toBeNull()
    // 데스크톱과 같은 입력 카드(TextShareBox)를 그대로 쓴다
    for (const id of ['text-composer', 'send-box', 'choose-files', 'paste-button', 'text-share-button']) expect(empty.querySelector(`[data-testid="${id}"]`), id).not.toBeNull()
    expect(empty.querySelector('[data-testid="text-input"]').getAttribute('placeholder')).toBe('입력하거나 붙여넣기')
    expect(empty.textContent).not.toContain('무엇을 보낼까요?') // 모바일은 제목·안내 문구 없이 입력 카드부터
    expect(empty.querySelector('[data-testid="brand-row"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="mobile-composer"]')).toBeNull() // 입력창은 하나만
    const landing = document.querySelectorAll('[data-testid="landing-content"]')
    expect(landing).toHaveLength(1)
    expect(landing[0].textContent).toContain('PC와 스마트폰 사이')
    expect(landing[0].closest('[data-testid="mobile-feed"]')).toBeNull()
    expect(document.querySelector('[data-testid="mobile-feed"]').textContent).not.toContain('PC와 스마트폰 사이')
    // 붙여넣기 버튼은 기존 paste-content 이벤트를 올린다
    empty.querySelector('[data-testid="paste-button"]').click()
    expect(w.emitted('paste-content')).toHaveLength(1)
    w.unmount()
  })
})

describe('모바일 항목이 있으면', () => {
  it('빈 화면 대신 하단 Composer가 보인다', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: { ...base, files: [{ id: 'a' }] }, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    expect(document.querySelector('[data-testid="mobile-empty"]')).toBeNull()
    expect(document.querySelector('[data-testid="mobile-composer"]').style.display).not.toBe('none')
    w.unmount()
  })
  it('빈 화면에서 보내면 share-text가 올라가고 TextShareBox가 입력을 비운다', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    const box = document.querySelector('[data-testid="mobile-empty"] [data-testid="text-input"]')
    box.value = '안녕'; box.dispatchEvent(new Event('input'))
    await nextTick()
    document.querySelector('[data-testid="mobile-empty"] #text-compose-form').dispatchEvent(new Event('submit', { cancelable: true }))
    await nextTick()
    const [payload] = w.emitted('share-text')[0]
    expect(payload.content).toBe('안녕')
    payload.done(true)
    await nextTick()
    expect(box.value).toBe('')
    w.unmount()
  })
})

describe('모바일 빈 화면 배치', () => {
  it('내용은 위쪽 정렬(가운데 정렬 아님), 브랜드 줄은 아래에 고정', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    const top = document.querySelector('[data-testid="mobile-empty"] > div')
    expect(top.classList.contains('justify-start')).toBe(true)
    expect(top.classList.contains('justify-center')).toBe(false)
    expect(top.classList.contains('pt-4')).toBe(true)
    const kids = [...document.querySelector('[data-testid="mobile-empty"]').children]
    expect(kids[kids.length - 1].getAttribute('data-testid')).toBe('brand-row')
    w.unmount()
  })
})

describe('모바일 빈 화면 입력 카드: Enter 전송·보내기 라벨', () => {
  const setup = async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }))
    const w = mountRoomView(RoomScreen, { props: base, global: { plugins: [i18n], stubs }, attachTo: document.body })
    await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 60))
    const box = document.querySelector('[data-testid="mobile-empty"] [data-testid="text-input"]')
    box.value = '안녕'; box.dispatchEvent(new Event('input')); await nextTick()
    return { w, box }
  }
  const key = (el, init) => { const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); el.dispatchEvent(ev); return ev }
  it('Enter는 보내고 Shift+Enter·IME 조합 중에는 보내지 않는다', async () => {
    const { w, box } = await setup()
    key(box, { key: 'Enter', shiftKey: true })
    key(box, { key: 'Enter', isComposing: true })
    key(box, { key: 'Enter', keyCode: 229 })
    expect(w.emitted('share-text')).toBeUndefined()
    expect(key(box, { key: 'Enter' }).defaultPrevented).toBe(true)
    expect(w.emitted('share-text')[0][0].content).toBe('안녕')
    w.unmount()
  })
  it('보내기 버튼 라벨은 보내기, 하단 탭은 "공유 탭"이라는 별도 이름', async () => {
    const { w } = await setup()
    expect(document.querySelector('[data-testid="mobile-empty"] [data-testid="text-share-button"]').textContent.trim()).toBe('보내기')
    expect(document.querySelector('[data-testid="nav-share"]').getAttribute('aria-label')).toBe('공유 탭')
    w.unmount()
  })
})
