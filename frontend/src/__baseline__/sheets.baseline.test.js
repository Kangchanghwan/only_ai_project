// 구조 정리 전 기준선: 시트 열기/닫기/Esc/뒤로 가기(popstate) "현재 동작"을 고정한다. 앱 코드는 바꾸지 않았다.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../i18n/index.js'
import DevicesSheet from '../components/mobile/DevicesSheet.vue'
import ConfirmSheet from '../components/mobile/ConfirmSheet.vue'
import FileListHeader from '../components/mobile/FileListHeader.vue'
import MobileShell from '../components/mobile/MobileShell.vue'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext'

const ctx = () => ({ states: ref({}), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), incoming: ref(null), open: vi.fn() })
const gl = { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx() } }
const esc = (target = document) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
const pop = () => window.dispatchEvent(new PopStateEvent('popstate'))
afterEach(() => { document.body.innerHTML = ''; document.body.className = '' })

describe('기준선: DevicesSheet', () => {
  it('open 이면 보이고 Esc·닫기 버튼은 close 를 낸다 (닫는 것은 부모의 몫)', async () => {
    const w = mount(DevicesSheet, { props: { open: true, devices: [], me: null }, global: gl, attachTo: document.body })
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(true)
    esc()
    expect(w.emitted('close')).toHaveLength(1)
    await w.get('[data-testid="devices-sheet-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(2)
    await w.setProps({ open: false })
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(false)
    w.unmount()
  })
  it('2단계: 뒤로 가기(popstate)로 close 를 낸다', () => {
    const w = mount(DevicesSheet, { props: { open: true, devices: [], me: null }, global: gl, attachTo: document.body })
    pop()
    expect(w.emitted('close')).toHaveLength(1)
    w.unmount()
  })
})

describe('기준선: ConfirmSheet', () => {
  it('open 이면 body 로 텔레포트되어 보이고, 확인/취소/Esc 가 각각 ok/cancel/cancel', async () => {
    const w = mount(ConfirmSheet, { props: { open: true, title: 'T', body: 'B', okLabel: '확인', cancelLabel: '취소' }, global: gl, attachTo: document.body })
    expect(document.querySelector('[data-testid="confirm-sheet"]')).toBeTruthy()
    document.querySelector('[data-testid="confirm-ok"]').click()
    document.querySelector('[data-testid="confirm-cancel"]').click()
    esc(window)
    expect(w.emitted('ok')).toHaveLength(1)
    expect(w.emitted('cancel')).toHaveLength(2)
    w.unmount()
  })
  it('2단계: 뒤로 가기(popstate)는 cancel 이다', () => {
    const w = mount(ConfirmSheet, { props: { open: true, title: 'T', body: 'B' }, global: gl, attachTo: document.body })
    pop()
    expect(w.emitted('cancel')).toHaveLength(1)
    w.unmount()
  })
})

describe('기준선: 파일 목록 ⋯ 시트 / 방 바꾸기 시트', () => {
  it('⋯ 시트: 눌러서 열고 popstate(2단계)와 Esc 로 닫힌다', async () => {
    const w = mount(FileListHeader, { props: { count: 2 }, global: gl, attachTo: document.body })
    await w.get('[data-testid="file-more"]').trigger('click')
    expect(w.find('[data-testid="file-more-sheet"]').exists()).toBe(true)
    pop(); await w.vm.$nextTick()
    expect(w.find('[data-testid="file-more-sheet"]').exists()).toBe(false)
    await w.get('[data-testid="file-more"]').trigger('click')
    expect(w.find('[data-testid="file-more-sheet"]').exists()).toBe(true)
    esc(); await w.vm.$nextTick()
    expect(w.find('[data-testid="file-more-sheet"]').exists()).toBe(false)
    w.unmount()
  })
  it('방 바꾸기 시트: 헤더 탭으로 열고 popstate(2단계)와 Esc 로 닫힌다', async () => {
    const w = mount(MobileShell, { global: gl, attachTo: document.body })
    await w.get('[data-testid="room-bar-switch"]').trigger('click')
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(true)
    pop(); await w.vm.$nextTick()
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    await w.get('[data-testid="room-bar-switch"]').trigger('click')
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(true)
    esc(); await w.vm.$nextTick()
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    w.unmount()
  })
  it('기기 시트: 헤더 기기 버튼으로 열린다', async () => {
    const w = mount(MobileShell, { global: gl, attachTo: document.body })
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(true)
    w.unmount()
  })
})
