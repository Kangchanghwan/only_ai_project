import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import Composer from './Composer.vue'
import { useLockState } from '../../composables/items/useLockState'
import { _resetNewMarks } from '../../composables/items/useNewMarks'

const mk = (props = {}) => mount(Composer, { props: { scope: 'ip', ...props }, attachTo: document.body, global: { plugins: [i18n] } })
beforeEach(() => {
  localStorage.clear(); _resetNewMarks()
  useLockState().resetLockState()
})

describe('모바일 입력줄 잠금 버튼', () => {
  it('같은 네트워크·전체 공유에는 보이고, 1:1·그룹 방에는 없다', () => {
    for (const scope of ['ip', 'global']) { const w = mk({ scope }); expect(w.find('[data-testid="composer-lock"]').exists()).toBe(true); w.unmount() }
    for (const scope of ['prv:abc', 'prv:g_xyz']) { const w = mk({ scope }); expect(w.find('[data-testid="composer-lock"]').exists()).toBe(false); w.unmount() }
  })
  it('44x44, 0 radius, 꺼짐 = 1px 테두리, aria-label·aria-pressed=false, 순서 [+] [잠금] [입력] [보내기]', () => {
    const w = mk()
    const b = w.get('[data-testid="composer-lock"]')
    expect(b.classes()).toEqual(expect.arrayContaining(['w-11', 'h-11', 'rounded-none', 'border']))
    expect(b.attributes('aria-label')).toBe('비밀번호로 잠그기')
    expect(b.attributes('aria-pressed')).toBe('false')
    const kids = [...w.get('[data-testid="mobile-compose-form"]').element.children].map((e) => e.querySelector('[data-testid]')?.dataset.testid || e.dataset.testid)
    expect(kids).toEqual(['composer-plus', 'composer-lock', 'text-input', 'text-share-button'])
    w.unmount()
  })
  it('누르면 비밀번호 입력줄, 짧으면 오류, 정하면 켜짐(aria-pressed=true, 보라 채움, 보내기 보라) → 다시 누르면 꺼짐', async () => {
    const w = mk()
    await w.get('[data-testid="composer-lock"]').trigger('click')
    expect(w.find('[data-testid="lock-form"]').exists()).toBe(true)
    await w.get('[data-testid="lock-password"]').setValue('a')
    await w.get('[data-testid="lock-form"]').trigger('submit')
    expect(w.get('[data-testid="lock-form-hint"]').classes()).toContain('text-primary')
    expect(useLockState().isLocked('ip')).toBe(false)
    await w.get('[data-testid="lock-password"]').setValue('abcd1234')
    await w.get('[data-testid="lock-form"]').trigger('submit')
    await vi.waitFor(() => expect(useLockState().isLocked('ip')).toBe(true), { timeout: 5000 })
    await w.vm.$nextTick()
    const b = w.get('[data-testid="composer-lock"]')
    expect(b.attributes('aria-pressed')).toBe('true')
    expect(b.classes()).toContain('bg-lock')
    expect(w.get('[data-testid="text-share-button"]').classes()).toContain('bg-lock')
    expect(w.find('[data-testid="lock-form"]').exists()).toBe(false)
    expect(w.find('[data-testid="lock-bar"]').exists()).toBe(true)
    await b.trigger('click')
    expect(useLockState().isLocked('ip')).toBe(false)
    expect(w.get('[data-testid="composer-lock"]').attributes('aria-pressed')).toBe('false')
    expect(w.get('[data-testid="text-share-button"]').classes()).toContain('bg-ink')
    w.unmount()
  })
  it('비활성(disabled)이면 잠금 버튼도 눌리지 않는다', () => {
    const w = mk({ disabled: true })
    expect(w.get('[data-testid="composer-lock"]').attributes('disabled')).toBeDefined()
    w.unmount()
  })
  it('잠금 버튼에 N 표시가 없다', () => {
    const w = mk()
    expect(w.find('[data-testid="new-mark"]').exists()).toBe(false)
  })

})

describe('모바일 입력줄 잠금 입력: 취소', () => {
  it('4자 미만이면 적용이 비활성, 취소를 누르면 폼이 닫히고 입력이 비워진다', async () => {
    const w = mk()
    await w.get('[data-testid="composer-lock"]').trigger('click')
    expect(w.get('[data-testid="lock-apply"]').attributes('disabled')).toBeDefined()
    await w.get('[data-testid="lock-password"]').setValue('abc')
    expect(w.get('[data-testid="lock-apply"]').attributes('disabled')).toBeDefined()
    await w.get('[data-testid="lock-password"]').setValue('abcd')
    expect(w.get('[data-testid="lock-apply"]').attributes('disabled')).toBeUndefined()
    expect(w.get('[data-testid="lock-cancel"]').text()).toBe('취소')
    await w.get('[data-testid="lock-cancel"]').trigger('click')
    expect(w.find('[data-testid="lock-form"]').exists()).toBe(false)
    await w.get('[data-testid="composer-lock"]').trigger('click')
    expect(w.get('[data-testid="lock-password"]').element.value).toBe('')
    expect(useLockState().isLocked('ip')).toBe(false)
    w.unmount()
  })
})
