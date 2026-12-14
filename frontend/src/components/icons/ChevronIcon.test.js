import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ChevronIcon from './ChevronIcon.vue'

describe('ChevronIcon', () => {
  it('기본은 아래 방향, 크기 18, aria-hidden, 같은 꺾쇠 모양', () => {
    const w = mount(ChevronIcon)
    const svg = w.get('svg')
    expect(svg.attributes('data-dir')).toBe('down')
    expect(svg.attributes('width')).toBe('18')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('stroke-width')).toBe('2.5')
    expect(w.get('polyline').attributes('points')).toBe('6 9 12 15 18 9')
  })
  it('dir 별 클래스와 size', () => {
    for (const d of ['down', 'up', 'right']) expect(mount(ChevronIcon, { props: { dir: d, size: 16 } }).get('svg').classes()).toContain(`chevron-${d}`)
    expect(mount(ChevronIcon, { props: { size: 16 } }).get('svg').attributes('width')).toBe('16')
  })
})
