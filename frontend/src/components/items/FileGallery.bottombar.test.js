// 7단계: 목록 머리줄을 없애고 하단 줄로 옮긴 동작 (PC 고정 줄, 선택 모드 교체, 텍스트도 선택)
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n/index.js'
import FileGallery from './FileGallery.vue'
import MobileShell from '../mobile/MobileShell.vue'
import { h } from 'vue'

const files = [1, 2, 3].map((n) => ({ name: `f${n}.pdf`, size: 1000, type: 'application/pdf', roomId: 'r', created: 1000 - n, url: 'http://x/' + n }))
const texts = [{ id: 't1', content: '안녕', timestamp: 2000 }, { id: 't2', content: '반가워', timestamp: 1500 }]
const mk = (props = {}) => mount(FileGallery, { props: { files, texts, roomId: 'r', mobile: true, ...props }, global: { plugins: [i18n] }, attachTo: document.body })
afterEach(() => { document.body.innerHTML = '' })

describe('PC: 화면 아래 붙는 줄', () => {
  it('목록 머리줄은 없고, 아래 고정 줄에 "텍스트 2 · 파일 3" [선택] [⋯]', () => {
    const w = mk()
    expect(w.find('[data-testid="file-list-header"]').exists()).toBe(false)
    const bar = w.get('[data-testid="list-bottom-bar"]')
    expect(bar.classes()).toEqual(expect.arrayContaining(['sticky', 'bottom-0']))
    expect(bar.get('[data-testid="file-count"]').text()).toBe('텍스트 2 · 파일 3')
    expect(bar.find('[data-testid="file-select-toggle"]').exists()).toBe(true)
    expect(bar.find('[data-testid="file-more"]').exists()).toBe(true)
    // 줄은 목록 뒤(아래)에 있다
    const html = w.html()
    expect(html.indexOf('data-testid="unified-list"')).toBeLessThan(html.indexOf('data-testid="list-bottom-bar"'))
    w.unmount()
  })
  it('빈 목록이면 줄이 없다(개수 0 표시 안 함)', () => {
    const w = mk({ files: [], texts: [] })
    expect(w.find('[data-testid="list-bottom-bar"]').exists()).toBe(false)
    w.unmount()
  })
  it('[선택]을 누르면 같은 자리에서 선택 바로 바뀐다', async () => {
    const w = mk()
    await w.get('[data-testid="file-select-toggle"]').trigger('click')
    const bar = w.get('[data-testid="list-bottom-bar"]')
    expect(bar.find('[data-testid="selection-bar"]').exists()).toBe(true)
    expect(bar.find('[data-testid="file-list-bar"]').exists()).toBe(false)
    w.unmount()
  })
  it('행 본문을 누르면 선택 모드로 들어가며 그 행이 선택되고, 텍스트 행도 같다(전체 5개 중)', async () => {
    const w = mk()
    await w.findAll('[data-testid="text-entry"]')[0].trigger('click')
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(true)
    expect(w.get('[data-testid="sel-count"]').text()).toBe('1개 선택')
    await w.findAll('.file-row').find((r) => r.attributes('data-testid') !== 'text-entry').trigger('click')
    expect(w.get('[data-testid="sel-count"]').text()).toBe('2개 선택')
    w.unmount()
  })
  it('전체 선택은 파일+텍스트 전부, 삭제는 (파일 목록, 텍스트 id 목록)으로 넘긴다. 받기는 파일 수만', async () => {
    const onDel = vi.fn()
    const w = mk({ onDeleteSelected: onDel })
    await w.get('[data-testid="file-select-toggle"]').trigger('click')
    await w.get('[data-testid="sel-all"]').trigger('click')
    expect(w.get('[data-testid="sel-count"]').text()).toBe('5개 선택')
    await w.get('[data-testid="sel-delete"]').trigger('click')
    expect(onDel).toHaveBeenCalledTimes(1)
    expect(onDel.mock.calls[0][0].map((f) => f.name)).toEqual(['f1.pdf', 'f2.pdf', 'f3.pdf'])
    expect(onDel.mock.calls[0][1]).toEqual(['t1', 't2'])
    w.unmount()
  })
  it('텍스트만 고르면 받기는 꺼지고 삭제는 켜진다', async () => {
    const w = mk()
    await w.findAll('[data-testid="text-entry"]')[1].trigger('click')
    expect(w.get('[data-testid="sel-download"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="sel-delete"]').attributes('disabled')).toBeUndefined()
    w.unmount()
  })
  it('편집은 행 탭으로 열리지 않는다(행 탭 = 선택)', async () => {
    const onEdit = vi.fn()
    const w = mk({ files: [{ ...files[0], name: 'a.docx' }], texts: [], onEditFile: onEdit })
    await w.get('[data-testid="file-name"]').trigger('click')
    expect(onEdit).not.toHaveBeenCalled()
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('모바일 셸: 입력줄 바로 위 줄과 공유 탭 배지', () => {
  const shell = (props = {}) => mount(MobileShell, {
    props: { itemCount: 5, ...props },
    slots: { feed: () => h(FileGallery, { files, texts, roomId: 'r', mobile: true }) },
    global: { plugins: [i18n] }, attachTo: document.body
  })
  it('줄은 피드 밖(스크롤 영역 아래)·입력줄 위 자리에 그려지고, 선택 모드에서는 내비 자리의 선택 바로 바뀐다', async () => {
    const w = shell()
    await w.vm.$nextTick(); await w.vm.$nextTick()
    const slot = w.get('[data-testid="list-bar-slot"]')
    expect(slot.find('[data-testid="file-list-bar"]').exists()).toBe(true)
    expect(w.get('[data-testid="mobile-feed"]').find('[data-testid="file-list-bar"]').exists()).toBe(false)
    expect(slot.get('[data-testid="file-count"]').text()).toBe('텍스트 2 · 파일 3')
    await slot.get('[data-testid="file-select-toggle"]').trigger('click')
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.find('[data-testid="list-bar-slot"] [data-testid="file-list-bar"]').exists()).toBe(false)
    expect(w.get('[data-testid="selection-bar-slot"] [data-testid="selection-bar"]').exists()).toBe(true)
    w.unmount()
  })
  it('공유 탭 아이콘에 전체 항목 수 숫자 배지', async () => {
    const w = shell({ itemCount: 5 })
    expect(w.get('[data-testid="nav-share-count"]').text()).toBe('5')
    w.unmount()
  })
})
