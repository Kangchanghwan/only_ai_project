import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import SenderLabel from './SenderLabel.vue'
import { SENDER_CONTEXT_KEY } from '../../utils/senderContext'

describe('SenderLabel 나간 기기', () => {
  it('보이는 글자에 "(나간 기기)"가 없고, 아바타는 흐리게, 낭독기용 sr-only 로만 남는다', () => {
    const sender = { socketId: 'gone', identity: { adj: 0, animal: 1, suffix: 1 } }
    const w = mount(SenderLabel, { props: { sender }, global: { plugins: [i18n], provide: { [SENDER_CONTEXT_KEY]: { mySocketId: ref('me'), myIdentity: ref(null), devices: ref([]) } } } })
    const label = w.get('[data-testid="sender-label"]')
    expect(label.attributes('data-state')).toBe('left')
    expect(label.get('span.truncate').text()).not.toContain('나간')
    expect(label.get('.sr-only').text()).toBe('(나간 기기)')
    expect(label.html()).toContain('grayscale')
    expect(label.classes()).toContain('whitespace-nowrap')
  })
})
