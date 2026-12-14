import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (v) => `data:${v}`) } }))
const track = vi.hoisted(() => vi.fn())
vi.mock('../../utils/analytics', () => ({ trackEvent: track }))
const { default: PhoneConnectSheet } = await import('./PhoneConnectSheet.vue')
// qrcode를 필요할 때 불러오므로 import가 끝날 때까지 한 번 더 기다린다
const flushQr = async () => { await flushPromises(); await vi.dynamicImportSettled(); await flushPromises() }
const URL1 = 'https://www.clipboardapp.org/#/qc?s=a&g=AbCd12'
const q = (id) => document.body.querySelector(`[data-testid="${id}"]`)
const mk = (props) => mount(PhoneConnectSheet, { props: { open: true, qrUrl: URL1, ...props }, attachTo: document.body, global: { plugins: [i18n] } })
beforeEach(() => { track.mockClear(); i18n.global.locale.value = 'ko'; document.body.innerHTML = '' })

describe('PhoneConnectSheet', () => {
  it('닫혀 있으면 아무것도 그리지 않는다', () => {
    const w = mount(PhoneConnectSheet, { props: { open: false }, attachTo: document.body, global: { plugins: [i18n] } })
    expect(q('phone-connect-sheet')).toBeNull()
    w.unmount()
  })
  it('제목, QR 주소, 두 줄 문구를 보인다', async () => {
    const w = mk()
    await flushQr()
    const sheet = q('phone-connect-sheet')
    expect(sheet.querySelector('h2').textContent).toBe('다른 기기 초대하기')
    expect(sheet.querySelector('[data-testid="wake-qr-img"]').getAttribute('data-qr-value')).toBe(URL1)
    expect(sheet.querySelector('[data-testid="wake-qr-line1"]').textContent).toBe('폰 카메라로 찍으면 바로 연결돼요')
    expect(sheet.querySelector('[data-testid="wake-qr-line2"]').textContent).toContain('같은 네트워크로 바로 들어와요')
    expect(sheet.querySelector('[data-testid="wake-qr-line2"]').textContent).toContain('1:1 연결 요청이 와요')
    expect(sheet.className).toContain('z-[70]')
    w.unmount()
  })
  it('열면 닫기 버튼에 포커스가 가고, 닫기·Esc·배경 클릭이 close를 낸다', async () => {
    const w = mk()
    await flushQr()
    expect(document.activeElement).toBe(q('phone-connect-close'))
    q('phone-connect-close').click()
    expect(w.emitted('close')).toHaveLength(1)
    q('phone-connect-close').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('close')).toHaveLength(2)
    q('phone-connect-sheet').click()
    expect(w.emitted('close')).toHaveLength(3)
    w.unmount()
  })
  it('ip 모드는 qr_open 이벤트를 보내지 않는다', async () => {
    const w = mk()
    await flushPromises()
    expect(track).not.toHaveBeenCalled()
    w.unmount()
  })
  it('global 모드: 제목, 고정 전체 공유 QR 주소, 두 줄 문구(둘째 줄은 sage 글자색), qr_open 이벤트', async () => {
    const w = mk({ mode: 'global' })
    await flushPromises()
    const sheet = q('phone-connect-sheet')
    expect(sheet.querySelector('h2').textContent).toBe('휴대폰에서 열기')
    expect(sheet.querySelector('[data-testid="wake-qr-img"]').getAttribute('data-qr-value')).toBe('https://www.clipboardapp.org/?utm_source=qr&utm_medium=global_tab&open=global')
    expect(sheet.textContent).toContain('찍으면 전체 공유가 바로 열려요')
    const l2 = sheet.querySelector('[data-testid="wake-qr-line2"]')
    expect(l2.textContent).toBe('전체 공유는 모든 사용자가 볼 수 있어요')
    expect(l2.className).toContain('text-scope-global')
    expect(track).toHaveBeenCalledWith('qr_open', { qr_type: 'global' })
    w.unmount()
  })
})

describe('PhoneConnectSheet 다른 네트워크 목록', () => {
  const others = [{ socketId: 'o1', identity: { adj: 2, animal: 2, suffix: 0 }, browser: 'chrome', os: 'mac', deviceLabel: 'mac', deviceType: 'desktop', joinedAt: Date.now() - 60000 }]
  it('같은 네트워크 모드: QR 아래에 접힌 "다른 네트워크 기기 N대" 목록(pair)', async () => {
    const w = mk({ otherNetwork: others })
    await flushQr()
    const list = q('other-network-list')
    expect(list.getAttribute('data-mode')).toBe('pair')
    expect(q('other-network-title').textContent).toBe('다른 네트워크 기기 1대 (1:1 연결)')
    expect(q('other-network-body')).toBeNull()
    w.unmount()
  })
  it('목록이 비었거나 전체 공유 모드면 없다', async () => {
    const a = mk({ otherNetwork: [] }); await flushQr()
    expect(q('other-network-list')).toBeNull(); a.unmount()
    const b = mk({ mode: 'global', otherNetwork: others }); await flushQr()
    expect(q('other-network-list')).toBeNull(); b.unmount()
  })
})
