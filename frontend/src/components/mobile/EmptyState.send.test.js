import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import MobileShell from './MobileShell.vue'

const g = { plugins: [i18n] }
const shell = (props = {}) => mount(MobileShell, { props: { showEmpty: true, ...props }, global: g, attachTo: document.body })

describe('빈 방: 가운데 입력 화면', () => {
  it('Composer는 숨기고, 제목·큰 입력·버튼·잠금 버튼·브랜드 줄을 보인다', () => {
    const w = shell()
    expect(w.get('[data-testid="mobile-composer"]').element.style.display).toBe('none')
    const e = w.get('[data-testid="mobile-empty"]')
    expect(e.text()).toContain('무엇을 보낼까요?')
    expect(e.text()).toContain('보낸 것은 이 방의 다른 기기에 바로 나타나요')
    for (const id of ['empty-input', 'empty-paste', 'empty-add-files', 'empty-share', 'empty-lock', 'brand-row']) expect(e.find(`[data-testid="${id}"]`).exists()).toBe(true)
    expect(e.get('[data-testid="empty-lock-state"]').text()).toBe('꺼짐')
    expect(e.get('[data-testid="brand-row"]').text()).toContain('Clipboard Share')
    expect(e.get('[data-testid="empty-input"]').attributes('placeholder')).toBe('입력하거나 붙여넣기')
    w.unmount()
  })
  it('공유 버튼은 입력이 비면 비활성, mousedown 기본동작을 막고, 누르면 share-text', async () => {
    const w = shell()
    const btn = w.get('[data-testid="empty-share"]')
    expect(btn.attributes('disabled')).toBeDefined()
    await w.get('[data-testid="empty-input"]').setValue('안녕')
    expect(btn.attributes('disabled')).toBeUndefined()
    const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    btn.element.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    await btn.trigger('click')
    const [payload] = w.emitted('share-text')[0]
    expect(payload.content).toBe('안녕')
    payload.done(true)
    await w.vm.$nextTick()
    expect(w.get('[data-testid="empty-input"]').element.value).toBe('')
    w.unmount()
  })
  it('입력은 빈 화면 ↔ 목록 화면(Composer)에서 공유된다', async () => {
    const w = shell()
    await w.get('[data-testid="empty-input"]').setValue('임시 글')
    await w.setProps({ showEmpty: false })
    expect(w.find('[data-testid="mobile-empty"]').exists()).toBe(false)
    expect(w.get('[data-testid="mobile-composer"]').element.style.display).not.toBe('none')
    expect(w.get('[data-testid="mobile-composer"] [data-testid="text-input"]').element.value).toBe('임시 글')
    w.unmount()
  })
  it('비밀번호 걸기 버튼은 인라인 비밀번호 입력을 연다', async () => {
    const w = shell()
    await w.get('[data-testid="empty-lock"]').trigger('click')
    expect(w.find('[data-testid="empty-lock-form"]').exists()).toBe(true)
    w.unmount()
  })
  it('붙여넣기는 paste-content, 파일·사진 추가는 Composer 파일 입력을 연다', async () => {
    const w = shell()
    await w.get('[data-testid="empty-paste"]').trigger('click')
    expect(w.emitted('paste-content')).toHaveLength(1)
    let clicked = 0
    w.get('[data-testid="mobile-composer"] [data-testid="file-input"]').element.addEventListener('click', () => clicked++)
    await w.get('[data-testid="empty-add-files"]').trigger('click')
    expect(clicked).toBe(1)
    w.unmount()
  })
})

describe('전송 성공 후 공유 입력 비우기', () => {
  it('빈 화면에서 보내고 화면이 목록으로 바뀐 뒤 done(true)가 와도 Composer 입력이 비워진다', async () => {
    const w = shell()
    await w.get('[data-testid="empty-input"]').setValue('보낼 글')
    await w.get('[data-testid="empty-share"]').trigger('click')
    const [payload] = w.emitted('share-text')[0]
    await w.setProps({ showEmpty: false }) // 항목이 생겨 목록 화면으로 전환
    expect(w.get('[data-testid="mobile-composer"] [data-testid="text-input"]').element.value).toBe('보낼 글')
    payload.done(true)
    await w.vm.$nextTick()
    expect(w.get('[data-testid="mobile-composer"] [data-testid="text-input"]').element.value).toBe('')
    w.unmount()
  })
  it('실패(done(false))면 입력을 남기고, Composer에서 보낸 경우도 성공하면 비운다', async () => {
    const w = shell({ showEmpty: false })
    const input = w.get('[data-testid="mobile-composer"] [data-testid="text-input"]')
    await input.setValue('abc')
    await w.get('[data-testid="mobile-compose-form"]').trigger('submit')
    const [p1] = w.emitted('share-text')[0]
    p1.done(false); await w.vm.$nextTick()
    expect(input.element.value).toBe('abc')
    p1.done(true); await w.vm.$nextTick()
    expect(input.element.value).toBe('')
    w.unmount()
  })
})
