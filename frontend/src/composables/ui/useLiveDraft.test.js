import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import Composer from '../../components/mobile/Composer.vue'
import TextShareBox from '../../components/items/TextShareBox.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })
const typeComposing = async (w, sel, text) => {
  const el = w.get(sel).element
  el.dispatchEvent(new CompositionEvent('compositionstart'))
  el.value = text
  el.dispatchEvent(new Event('input', { bubbles: true })) // Vue의 v-model은 이 시점의 input을 무시한다
  await w.vm.$nextTick()
  return el
}

describe('IME 조합 중에도 보내기가 켜진다', () => {
  it('모바일 Composer: 조합 중 글자가 있으면 보내기가 켜지고, 누르면 전체 글자를 한 번만 보낸다', async () => {
    const w = mount(Composer, { global: { plugins: [i18n] }, attachTo: document.body })
    const btn = () => w.get('[data-testid="text-share-button"]')
    expect(btn().attributes('disabled')).toBeDefined()
    const el = await typeComposing(w, '[data-testid="text-input"]', '안녕하세')
    expect(btn().attributes('disabled')).toBeUndefined()
    await btn().trigger('submit')
    await w.get('form').trigger('submit')
    const ev = w.emitted('share-text')
    expect(ev).toHaveLength(1)
    expect(ev[0][0].content).toBe('안녕하세')
    ev[0][0].done(true)
    await w.vm.$nextTick()
    expect(el.value).toBe('')
    // 키보드가 나중에 마지막 글자를 다시 확정해도 되살아나지 않는다
    el.value = '안녕하세'
    el.dispatchEvent(new CompositionEvent('compositionend'))
    await w.vm.$nextTick()
    expect(el.value).toBe('')
    expect(btn().attributes('disabled')).toBeDefined()
    w.unmount()
  })
  it('조합 중 Enter는 보내지 않는다', async () => {
    const w = mount(Composer, { global: { plugins: [i18n] }, attachTo: document.body })
    const el = await typeComposing(w, '[data-testid="text-input"]', '가나')
    await w.get('[data-testid="text-input"]').trigger('keydown', { key: 'Enter', isComposing: true, keyCode: 229 })
    expect(w.emitted('share-text')).toBeUndefined()
    expect(el.value).toBe('가나')
    w.unmount()
  })
  it('빈 화면 입력 카드(TextShareBox)도 조합 중 보내기가 켜진다', async () => {
    const w = mount(TextShareBox, { global: { plugins: [i18n] }, attachTo: document.body })
    const btn = () => w.get('[data-testid="text-share-button"]')
    await typeComposing(w, '[data-testid="text-input"]', '안녕')
    expect(btn().attributes('disabled')).toBeUndefined()
    w.unmount()
  })
})
