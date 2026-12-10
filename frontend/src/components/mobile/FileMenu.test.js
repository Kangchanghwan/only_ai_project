import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import DownloadControls from '../DownloadControls.vue'
import ConfirmSheet from './ConfirmSheet.vue'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'
import { ref } from 'vue'

const rf = { usable: true, available: ref(true), state: ref('idle'), done: ref(0), failed: ref(0), start() {}, stop() {} }
const mk = (props) => mount(DownloadControls, { props: { totalCount: 4, ...props }, global: { plugins: [i18n], provide: { [RECEIVE_FOLDER_KEY]: rf } }, attachTo: document.body })

describe('모바일 선택 바', () => {
  it('모바일: 자동 저장·모든 파일 삭제 없음, ⋯(44px, aria) 뒤 시트에 모든 파일 삭제', async () => {
    const w = mk({ mobile: true })
    expect(w.find('[data-testid="dc-auto-save"]').exists()).toBe(false)
    expect(w.text()).not.toContain('모든 파일 삭제')
    const more = w.get('[data-testid="dc-more"]')
    expect(more.attributes('aria-label')).toBe('파일 메뉴 더 보기')
    expect(more.classes().join(' ')).toContain('dc-btn')
    await more.trigger('click')
    const clear = document.querySelector('[data-testid="dc-clear-all"]')
    expect(clear.textContent).toContain('모든 파일 삭제')
    expect(clear.className).toContain('text-danger')
    clear.click(); await w.vm.$nextTick()
    expect(w.emitted('clear-storage')).toHaveLength(1)
    expect(document.querySelector('[data-testid="dc-more-sheet"]')).toBeNull()
    w.unmount()
  })
  it('선택 시 다운로드·선택 삭제가 늘고 ⋯는 맨 끝', () => {
    const w = mk({ mobile: true, selectedCount: 2 })
    const btns = w.findAll('button')
    expect(btns[btns.length - 1].attributes('data-testid')).toBe('dc-more')
    expect(w.find('[data-testid="delete-selected"]').exists()).toBe(true)
    w.unmount()
  })
  it('데스크톱(기본): 자동 저장·모든 파일 삭제 그대로, ⋯ 없음', () => {
    const w = mk({})
    expect(w.find('[data-testid="dc-auto-save"]').exists()).toBe(true)
    expect(w.text()).toContain('모든 파일 삭제')
    expect(w.find('[data-testid="dc-more"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('ConfirmSheet', () => {
  it('취소/확인/배경/Esc', async () => {
    const w = mount(ConfirmSheet, { props: { open: true, title: 't', body: 'b', okLabel: '모두 삭제', cancelLabel: '취소' }, attachTo: document.body })
    expect(document.querySelector('[data-testid="confirm-ok"]').className).toContain('min-h-[48px]')
    document.querySelector('[data-testid="confirm-ok"]').click()
    document.querySelector('[data-testid="confirm-cancel"]').click()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('ok')).toHaveLength(1)
    expect(w.emitted('cancel').length).toBeGreaterThanOrEqual(2)
    w.unmount()
  })
})
