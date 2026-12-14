import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ko from '../../i18n/locales/ko.json'
import RoomBar from './RoomBar.vue'

const i18n = createI18n({ legacy: false, locale: 'ko', messages: { ko } })
const g = { plugins: [i18n] }
const me = { identity: 'a-1', socketId: 's0' }
const others = [{ identity: 'b-2', socketId: 's1' }, { identity: 'c-3', socketId: 's2' }]

describe('RoomBar 방 종류 아이콘·화살표·기기 수 뱃지', () => {
  it('scopeKind 별로 아이콘이 다르다 (ip=와이파이, global=지구본(초록), private=사람)', () => {
    const q = (k) => mount(RoomBar, { props: { label: 'x', scopeKind: k }, global: g }).get('[data-testid="header-icon"]')
    expect(q('ip').find('[data-testid="icon-wifi"]').exists()).toBe(true)
    const gl = q('global')
    expect(gl.find('[data-testid="icon-globe"]').exists()).toBe(true)
    expect(gl.get('[data-testid="icon-globe"]').classes()).toContain('text-[var(--color-bar-green)]')
    expect(q('private').find('[data-testid="icon-people"]').exists()).toBe(true)
  })
  it('방 이름 뒤에 아래 화살표, 기기 버튼 끝에 오른쪽 화살표', () => {
    const w = mount(RoomBar, { props: { label: '방', me, others }, global: g })
    expect(w.get('[data-testid="room-bar-switch"] [data-testid="icon-chevron"]').attributes('data-dir')).toBe('down')
    expect(w.get('[data-testid="room-bar-devices-button"] [data-testid="icon-chevron"]').attributes('data-dir')).toBe('right')
  })
  it('숫자 뱃지 = 나 포함 기기 수 (기기 목록 시트 제목과 같은 값)', () => {
    const w = mount(RoomBar, { props: { label: '방', me, others }, global: g })
    expect(w.get('[data-testid="room-bar-count-badge"]').text()).toBe('3')
    expect(w.get('[data-testid="room-bar-count-badge"]').classes()).toEqual(expect.arrayContaining(['bg-ink', 'w-4', 'h-4', 'rounded-full']))
  })
  it('혼자일 때 초대 칩은 그대로, 기기 버튼·뱃지는 없다', () => {
    const w = mount(RoomBar, { props: { label: '방', me, inviteChip: true }, global: g })
    expect(w.find('[data-testid="room-bar-invite-chip"]').exists()).toBe(true)
    expect(w.find('[data-testid="room-bar-count-badge"]').exists()).toBe(false)
  })
})
