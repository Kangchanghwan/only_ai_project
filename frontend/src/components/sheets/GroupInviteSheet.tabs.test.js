import { nextTick } from 'vue'
import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import GroupInviteSheet from './GroupInviteSheet.vue'
import i18n from '../../i18n/index.js'

let w
const sheet = { roomId: 'prv-g-' + 'ab12'.repeat(6), name: '교실', url: 'https://x/#a', qrDataUrl: 'data:image/png;base64,QR', loading: false }
const mountSheet = (props = {}) => {
  w = mount(GroupInviteSheet, { props: { sheet, ...props }, global: { plugins: [i18n] }, attachTo: document.body })
  return w
}
const q = (id) => document.body.querySelector(`[data-testid="${id}"]`)
afterEach(() => w?.unmount())

describe('GroupInviteSheet 탭', () => {
  it('탭은 [그림][QR][링크][터미널] 순서이고 기본은 QR', () => {
    mountSheet()
    const tabs = [...document.body.querySelectorAll('[role="tab"]')].map((b) => b.textContent)
    expect(tabs).toEqual(['그림', 'QR', '링크', '터미널'])
    expect(q('group-invite-tab-qr').getAttribute('aria-selected')).toBe('true')
    expect(q('group-invite-qr')).not.toBeNull()
    expect(q('picture-code-show')).toBeNull()
  })

  it('탭을 누르면 tab 이벤트, 좌우 화살표로도 옮긴다', async () => {
    mountSheet()
    q('group-invite-tab-link').click()
    q('group-invite-tab-qr').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    q('group-invite-tab-picture').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    // QR 에서 → 는 링크, 그림에서 ← 는 (맨 앞이므로) 맨 뒤 터미널 탭으로 돈다
    expect(w.emitted('tab')).toEqual([['link'], ['link'], ['terminal']])
  })

  it('그림 탭: 그림 4개·이름 줄을 보여 주고 QR과 복사 버튼은 숨긴다. 새 코드/들이기는 이벤트로 올라간다', async () => {
    mountSheet({ tab: 'picture', codeState: { code: [0, 1, 2, 3], expiresAt: Date.now() + 60000, request: { sessionId: 's', from: { deviceType: 'mobile', browser: 'Safari' } }, requestCount: 1 } })
    expect(q('picture-code-names').textContent).toBe('바나나 · 피자 · 로켓 · 우산')
    expect(q('group-invite-qr')).toBeNull()
    expect(q('group-invite-copy')).toBeNull()
    q('picture-code-renew').click()
    q('picture-code-reject').click()
    expect(w.emitted('code-renew')).toHaveLength(1)
    expect(w.emitted('code-decide')).toEqual([[false]])
  })

  it('터미널 탭: 같은 코드를 숫자 명령 한 줄로 보여 주고, 상자를 누르면 복사 이벤트가 올라가고 표시가 바뀐다(그림 타일은 없다)', async () => {
    mountSheet({ tab: 'terminal', codeState: { code: [17, 4, 23, 11], expiresAt: Date.now() + 60000, request: null, requestCount: 0 } })
    expect(q('terminal-code-text').textContent).toBe('curl -fsSL clipboardapp.org/c | sh -s 1704-2311')
    expect(q('picture-code-tile')).toBeNull()
    expect(q('group-invite-qr')).toBeNull()
    expect(q('group-invite-copy')).toBeNull()
    const hintBefore = q('terminal-code-copy').textContent.trim()
    q('terminal-code-command').click()
    expect(w.emitted('copy-command')).toEqual([['curl -fsSL clipboardapp.org/c | sh -s 1704-2311']])
    await nextTick()
    expect(q('terminal-code-copy').textContent.trim()).not.toBe(hintBefore)
  })

  it('터미널 탭에서도 승인 요청 카드가 뜨고 들이기가 올라간다', () => {
    mountSheet({ tab: 'terminal', codeState: { code: [0, 1, 2, 3], expiresAt: Date.now() + 60000, request: { sessionId: 's', from: { deviceType: 'desktop', browser: 'Unknown' } }, requestCount: 1 } })
    q('picture-code-approve').click()
    expect(w.emitted('code-decide')).toEqual([[true]])
  })

  it('링크 탭: 링크와 복사 버튼', () => {
    mountSheet({ tab: 'link' })
    expect(q('group-invite-link').textContent).toBe('https://x/#a')
    expect(q('group-invite-copy')).not.toBeNull()
    expect(q('group-invite-qr')).toBeNull()
  })
})
