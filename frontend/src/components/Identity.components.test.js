import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../i18n/index.js'
import SenderLabel from './devices/SenderLabel.vue'
import { SENDER_CONTEXT_KEY } from '../utils/senderContext'

const global = { plugins: [i18n] }
const fox = { adj: 1, animal: 1 }
const panda = { adj: 0, animal: 0 }
const owl = { adj: 2, animal: 10 }

const dev = (socketId, identity, extra = {}) => ({
  socketId, identity, deviceType: 'desktop', browser: 'Chrome', os: 'macOS', deviceLabel: 'mac', joinedAt: Date.now() - 3 * 60_000, ...extra
})

afterEach(() => { i18n.global.locale.value = 'ko' })

describe('SenderLabel (보낸 사람 표시)', () => {
  const provide = (extra = {}) => ({
    [SENDER_CONTEXT_KEY]: {
      mySocketId: ref('me'),
      myIdentity: ref(fox),
      devices: ref([dev('me', fox), dev('o', owl)]),
      ...extra
    }
  })
  const time = Date.now() - 3 * 60_000

  it('내 것은 "나 · 3분 전"', () => {
    const wrapper = mount(SenderLabel, { props: { sender: dev('me', fox), time }, global: { ...global, provide: provide() } })
    expect(wrapper.text()).toBe('나 · 3분 전')
    expect(wrapper.attributes('data-state')).toBe('me')
  })

  it('타인은 "졸린 판다 · 3분 전" 식으로 이름을 보여준다', () => {
    const wrapper = mount(SenderLabel, { props: { sender: dev('o', owl), time }, global: { ...global, provide: provide() } })
    expect(wrapper.text()).toBe('행복한 부엉이 · 3분 전')
    expect(wrapper.attributes('data-state')).toBe('present')
  })

  it('지금 방에 없는 기기는 "나간 기기"로 표시하고 동물을 회색 처리한다', () => {
    const wrapper = mount(SenderLabel, { props: { sender: dev('gone', panda), time }, global: { ...global, provide: provide() } })
    expect(wrapper.text()).toContain('졸린 판다')
    expect(wrapper.text()).toContain('나간 기기')
    expect(wrapper.attributes('data-state')).toBe('left')
    expect(wrapper.find('[data-testid="animal-avatar"]').classes()).toContain('grayscale')
  })

  it('sender 정보가 없으면 아무것도 그리지 않는다', () => {
    const wrapper = mount(SenderLabel, { props: { sender: null, time }, global: { ...global, provide: provide() } })
    expect(wrapper.find('[data-testid="sender-label"]').exists()).toBe(false)
  })

  it('영어 UI에서는 영어 이름/상대시간', () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(SenderLabel, { props: { sender: dev('o', owl), time }, global: { ...global, provide: provide() } })
    expect(wrapper.text()).toBe('Happy Owl · 3 minutes ago')
  })
})
