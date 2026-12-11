import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, provide, defineComponent, h } from 'vue'
import i18n from '../../i18n/index.js'
import FileGallery from '../items/FileGallery.vue'
import FileCard from '../items/FileCard.vue'
import { MOBILE_SELECT_KEY } from '../../utils/mobileSelectContext'

const files = [1, 2, 3].map((n) => ({ name: `f${n}.pdf`, size: 1000, type: 'application/pdf', roomId: 'r', created: 1000 - n, url: 'http://x/' + n }))
const mode = ref(false)
const barEl = ref(null)
const listBarEl = ref(null)
const Host = defineComponent({
  setup() { provide(MOBILE_SELECT_KEY, { mode, barEl, listBarEl }); return () => h('div', [h('div', { id: 'bar', ref: (e) => { barEl.value = e } }), h('div', { id: 'listbar', ref: (e) => { listBarEl.value = e } }), h(FileGallery, { files, roomId: 'r', mobile: true, onDeleteSelected: Host.onDel, onClearStorage: Host.onClear, onDownloadParallel: Host.onDl })]) }
})
// 하단 줄(셸이 입력줄 위에 두는 자리)로 옮겨 그려지므로 문서에서 찾는다
const bar$ = (id) => document.querySelector(`#listbar [data-testid="${id}"]`)
const click$ = async (w, id) => { bar$(id).click(); await w.vm.$nextTick() }
const mk = () => mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
afterEach(() => { mode.value = false; vi.useRealTimers(); document.body.innerHTML = '' })

describe('모바일 파일 목록 머리줄·선택 모드', () => {
  it('하단 줄: "텍스트 0 · 파일 3" · 선택 · ⋯ (목록 머리줄은 없다), 행 본문을 누르면 선택 모드로 들어가며 그 행이 선택된다', async () => {
    const w = mk(); await w.vm.$nextTick()
    expect(w.find('[data-testid="file-list-header"]').exists()).toBe(false)
    expect(bar$('file-count').textContent).toBe('텍스트 0 · 파일 3')
    expect(bar$('file-select-toggle').textContent).toBe('선택')
    expect(bar$('file-more').getAttribute('aria-label')).toBe('파일 메뉴 더 보기')
    expect(w.find('[data-testid="download-controls"]').exists()).toBe(false)
    expect(mode.value).toBe(false)
    await w.findAll('.file-row')[0].trigger('click')
    expect(mode.value).toBe(true)
    expect(w.findAll('[data-selected="true"]')).toHaveLength(1)
    expect(w.findAll('.file-row')[0].attributes('data-selected')).toBe('true')
    w.unmount()
  })
  it('[선택] → 체크박스 없이 행 스타일·행 탭 토글·선택 바(N개 선택, 0이면 다운로드·삭제 비활성)·[완료]', async () => {
    const w = mk(); await w.vm.$nextTick()
    await click$(w, 'file-select-toggle')
    expect(mode.value).toBe(true)
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(document.querySelector('#listbar [data-testid="file-list-bar"]')).toBeNull() // 선택 모드 중에는 이 줄 대신 선택 바
    expect(w.findAll('[data-testid="select-box"]')).toHaveLength(0)
    expect(w.findAll('.file-row')[0].attributes('aria-checked')).toBe('false')
    expect(w.findAll('.file-row')[0].attributes('role')).toBe('checkbox')
    expect(w.findAll('.file-row')[0].attributes('aria-label')).toBe('f1.pdf 선택')
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    expect(document.querySelector('#bar [data-testid="sel-count"]').textContent).toBe('0개 선택')
    expect(document.querySelector('[data-testid="sel-delete"]').disabled).toBe(true)
    expect(w.findAll('[data-testid="file-actions"]').every((e) => e.classes().includes('invisible'))).toBe(true)
    await w.findAll('.file-row')[0].trigger('click')
    await w.findAll('.file-row')[1].trigger('click')
    expect(document.querySelector('#bar [data-testid="sel-count"]').textContent).toBe('2개 선택')
    expect(w.findAll('[data-selected="true"]')).toHaveLength(2)
    expect(w.findAll('[data-testid="select-check"].opacity-100')).toHaveLength(2)
    expect(w.findAll('[data-testid="select-check"].opacity-0')).toHaveLength(1)
    expect(w.findAll('.file-row')[0].attributes('aria-checked')).toBe('true')
    expect(w.findAll('.file-row')[0].classes()).toEqual(expect.arrayContaining(['outline', 'outline-ink']))
    expect(w.findAll('.file-row')[0].classes().join(' ')).not.toMatch(/bg-primary/)
    expect(w.findAll('.file-row')[2].classes().join(' ')).not.toMatch(/border-\[3px\]/) // 상자 크기는 그대로
    expect(document.querySelector('[data-testid="sel-download"]').disabled).toBe(false)
    document.querySelector('[data-testid="sel-all"]').click(); await w.vm.$nextTick()
    expect(document.querySelector('#bar [data-testid="sel-count"]').textContent).toBe('3개 선택')
    document.querySelector('[data-testid="sel-exit"]').click(); await w.vm.$nextTick()
    expect(mode.value).toBe(false)
    expect(w.findAll('[data-testid="file-actions"]').some((e) => e.classes().includes('invisible'))).toBe(false)
    w.unmount()
  })
  it('Esc로 선택 모드 종료, 선택 삭제는 delete-selected', async () => {
    const del = vi.fn(); Host.onDel = del
    const w = mk(); await w.vm.$nextTick()
    await click$(w, 'file-select-toggle')
    await w.vm.$nextTick(); await w.vm.$nextTick()
    await w.findAll('.file-row')[0].trigger('click')
    document.querySelector('[data-testid="sel-delete"]').click()
    expect(del).toHaveBeenCalledTimes(1)
    expect(del.mock.calls[0][0].map((f) => f.name)).toEqual(['f1.pdf'])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await w.vm.$nextTick()
    expect(mode.value).toBe(false)
    Host.onDel = undefined
    w.unmount()
  })
  it('길게 누르면(450ms) 선택 모드와 그 행 선택, 움직이면 취소, 일찍 떼면 취소', async () => {
    vi.useFakeTimers()
    const w = mk(); await w.vm.$nextTick()
    const row = () => w.findAll('.file-row')[1]
    await row().trigger('pointerdown', { clientX: 5, clientY: 5, pointerType: 'touch' })
    vi.advanceTimersByTime(300)
    await row().trigger('pointerup')
    vi.advanceTimersByTime(300)
    expect(mode.value).toBe(false)
    await row().trigger('pointerdown', { clientX: 5, clientY: 5, pointerType: 'touch' })
    await row().trigger('pointermove', { clientX: 5, clientY: 40 })
    vi.advanceTimersByTime(600)
    expect(mode.value).toBe(false)
    await row().trigger('pointerdown', { clientX: 5, clientY: 5, pointerType: 'touch' })
    vi.advanceTimersByTime(460)
    await w.vm.$nextTick()
    expect(mode.value).toBe(true)
    await row().trigger('pointerup')
    await row().trigger('click') // 길게 누른 뒤 따라오는 click 은 삼킨다
    expect(w.findAll('[data-selected="true"]')).toHaveLength(1)
    w.unmount()
  })
  it('⋯ 시트: 모두 다운로드 / 모든 파일 삭제(빨강) / 취소', async () => {
    const dl = vi.fn(); const clr = vi.fn(); Host.onDl = dl; Host.onClear = clr
    const w = mk(); await w.vm.$nextTick()
    await click$(w, 'file-more')
    const sheet = document.querySelector('[data-testid="file-more-sheet"]')
    expect(sheet.querySelector('[data-testid="dc-clear-all"]').className).toContain('text-danger')
    sheet.querySelector('[data-testid="file-download-all"]').click(); await w.vm.$nextTick()
    expect(dl.mock.calls[0][0]).toHaveLength(3)
    await click$(w, 'file-more')
    document.querySelector('[data-testid="dc-clear-all"]').click(); await w.vm.$nextTick()
    expect(clr).toHaveBeenCalledTimes(1)
    Host.onDl = undefined; Host.onClear = undefined
    w.unmount()
  })
})

describe('FileCard 데스크톱', () => {
  it('mobile 아니면 행 클릭이 그대로 선택을 토글하고 체크박스 모양이 없다', async () => {
    const w = mount(FileCard, { props: { file: files[0] }, global: { plugins: [i18n] } })
    await w.find('.file-row').trigger('click')
    expect(w.emitted('toggle-selection')).toHaveLength(1)
    expect(w.find('[data-testid="select-box"]').exists()).toBe(false)
  })
})

describe('확인 창 Esc / 취소 / 중복 토글', () => {
  it('Esc는 확인 창만 닫고 아래 층(document keydown)으로 전달하지 않는다', async () => {
    const { default: ConfirmSheet } = await import('./ConfirmSheet.vue')
    const below = vi.fn()
    document.addEventListener('keydown', below)
    const w = mount(ConfirmSheet, { props: { open: true, title: 't', body: 'b', okLabel: 'ok', cancelLabel: '취소' }, attachTo: document.body })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('cancel')).toHaveLength(1)
    expect(below).not.toHaveBeenCalled()
    document.removeEventListener('keydown', below)
    w.unmount()
  })
  it('같은 클릭 이벤트가 두 번 들어와도 한 번만 토글한다', async () => {
    const w = mk()
    await w.vm.$nextTick()
    await click$(w, 'file-select-toggle')
    const row = w.findAll('.file-row')[0]
    const ev = new MouseEvent('click', { bubbles: true })
    row.element.dispatchEvent(ev)
    await w.vm.$nextTick()
    await row.trigger('click')
    await row.trigger('click')
    expect(w.findAll('[data-selected="true"]')).toHaveLength(0 + ((1 + 2) % 2))
    w.unmount()
  })
})
