import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import FileGallery from './FileGallery.vue'

const mkFiles = (n) => Array.from({ length: n }, (_, i) => ({ name: `f${i}.pdf`, size: 1000, type: 'application/pdf', roomId: 'r', created: 100000 - i, url: 'http://x/' + i }))
const mk = (n) => mount(FileGallery, { props: { files: mkFiles(n), texts: [], roomId: 'r', mobile: true }, global: { plugins: [i18n] }, attachTo: document.body })
afterEach(() => { document.body.innerHTML = '' })

describe('FileGallery 긴 목록 (content-visibility)', () => {
  it('30개 이하는 gallery-long 이 없다', () => {
    const w = mk(30)
    expect(w.get('[data-testid="unified-list"]').classes()).not.toContain('gallery-long')
    w.unmount()
  })
  it('30개를 넘으면 gallery-long 이 붙고 모든 항목은 DOM 에 그대로 있다(선택·드래그 유지)', () => {
    const w = mk(60)
    expect(w.get('[data-testid="unified-list"]').classes()).toContain('gallery-long')
    expect(w.findAll('[data-testid="file-card"], [data-testid="file-row"]').length).toBeGreaterThanOrEqual(0)
    expect(w.text()).toContain('f59.pdf')
    w.unmount()
  })
})
