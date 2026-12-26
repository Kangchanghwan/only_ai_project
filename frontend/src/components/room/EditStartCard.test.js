import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import EditStartCard from './EditStartCard.vue'

const phone = vi.hoisted(() => ({ v: false }))
vi.mock('../../utils/isPhone', () => ({ isPhone: () => phone.v }))
let w
const mk = (layout = 'side') => { w = mount(EditStartCard, { props: { layout }, global: { plugins: [i18n] } }) }
beforeEach(() => { phone.v = false })
afterEach(() => w?.unmount())

describe('편집 시작 카드', () => {
  it('PC 는 버튼 3개, 폰은 2개', () => {
    mk()
    expect(w.findAll('button')).toHaveLength(3)
    w.unmount(); phone.v = true
    mk('below')
    expect(w.findAll('button')).toHaveLength(2)
    expect(w.find('[data-testid="edit-start-video"]').exists()).toBe(false)
  })
  it('버튼은 파일 고르기만 열고, 고르면 pick 을 낸다', async () => {
    mk()
    const input = w.get('[data-testid="edit-start-input"]')
    const click = vi.spyOn(input.element, 'click').mockImplementation(() => {})
    await w.get('[data-testid="edit-start-photo"]').trigger('click')
    await w.vm.$nextTick()
    expect(click).toHaveBeenCalledTimes(1)
    expect(input.attributes('accept')).toContain('image/')
    expect(w.emitted('pick')).toBeUndefined()
    const f = new File(['a'], 'a.png')
    Object.defineProperty(input.element, 'files', { value: [f] })
    await input.trigger('change')
    expect(w.emitted('pick')).toEqual([[f]])
  })
})
