import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import ConnectionCard from './ConnectionCard.vue'
import i18n from '../i18n/index.js'
import { PAIR_CONTEXT_KEY } from '../utils/pairContext.js'

const dev = (socketId, a) => ({ socketId, identity: { adj: a, animal: a }, deviceType: 'desktop', browser: 'Chrome', os: 'macOS', joinedAt: Date.now() - 60_000 })
const ctx = { states: ref({}), incoming: ref(null), invite() {}, cancel() {}, open() {}, confirm() {} }
const global = { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx } }
const base = { scope: 'ip', devices: [dev('me', 1), dev('o', 2)], mySocketId: 'me', myIdentity: { adj: 1, animal: 1 }, wide: false }
const mk = (props = {}) => { i18n.global.locale.value = 'ko'; return mount(ConnectionCard, { props: { ...base, ...props }, global }) }

describe('ConnectionCard 휴대폰 초대 입구 (제목 줄 오른쪽 "＋ 휴대폰 초대" 버튼)', () => {
  it('다른 기기가 있으면 제목 줄에 버튼이 있고(좁은 화면에서도 숨기지 않음) 카드 줄에는 타일이 없다. 누르면 invite-phone', async () => {
    const w = mk()
    const btn = w.find('[data-testid="cards-header"] [data-testid="invite-phone-button"]')
    expect(btn.exists()).toBe(true)
    expect(btn.classes()).not.toContain('hidden')
    expect(btn.classes()).toEqual(expect.arrayContaining(['ml-auto', 'border', 'h-8']))
    expect(btn.classes()).not.toContain('border-dashed')
    // 설명 문구는 제목 줄 아래, 버튼은 제목과 같은 줄
    const title = w.find('[data-testid="other-count"]').element
    expect(title.parentElement.contains(btn.element)).toBe(true)
    expect(w.find('[data-testid="ip-notice"]').element.parentElement).toBe(w.find('[data-testid="cards-header"]').element)
    expect(btn.text()).toBe('＋ 휴대폰 초대')
    expect(w.find('[data-testid="invite-phone-card"]').exists()).toBe(false)
    expect(w.find('[data-testid="device-cards-strip"] [data-testid="invite-phone-button"]').exists()).toBe(false)
    await btn.trigger('click')
    expect(w.emitted('invite-phone')).toEqual([['ip']])
  })
  it('같은 네트워크 탭에서 혼자이거나 1:1 방이면 버튼이 없다 (혼자일 때는 빈 화면 QR 안내가 그대로)', () => {
    for (const w of [mk({ devices: [dev('me', 1)] }), mk({ scope: 'prv:abc' })]) {
      expect(w.find('[data-testid="invite-phone-button"]').exists()).toBe(false)
    }
    expect(mk({ devices: [dev('me', 1)] }).find('[data-testid="empty-state-qr"], [data-testid="empty-state-qr-placeholder"]').exists()).toBe(true)
  })
  it('전체 공유 탭은 기기 수와 상관없이 항상 "휴대폰에서 열기" 버튼이 있고 scope를 실어 invite-phone을 낸다', async () => {
    for (const devices of [[dev('me', 1)], [dev('me', 1), dev('o', 2)]]) {
      const w = mk({ scope: 'global', devices })
      const btn = w.find('[data-testid="invite-phone-button"]')
      expect(btn.text()).toBe('＋ 휴대폰에서 열기')
      expect(w.find('[data-testid="invite-phone-card"]').exists()).toBe(false)
      await btn.trigger('click')
      expect(w.emitted('invite-phone')).toEqual([['global']])
    }
  })
  it('전체 공유 탭에는 빈 방 QR 안내(empty-state)가 없다', () => {
    expect(mk({ scope: 'global', devices: [dev('me', 1)] }).find('[data-testid="empty-state"]').exists()).toBe(false)
  })
})
