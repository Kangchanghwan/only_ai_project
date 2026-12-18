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
afterEach(() => { localStorage.clear(); document.body.innerHTML = '' })

describe('PC: 카드 아래 고정 바(DownloadControls 칸)', () => {
  it('머리줄·옛 줄은 없고, sticky 바에 [전체 선택(전체 개수 배지)] [모두 받기] [모두 삭제]', () => {
    const w = mk()
    expect(w.find('[data-testid="file-list-header"]').exists()).toBe(false)
    expect(w.find('[data-testid="file-list-bar"]').exists()).toBe(false)
    const bar = w.get('[data-testid="pc-bottom-bar"]')
    expect(bar.classes()).toEqual(expect.arrayContaining(['sticky', 'bottom-0', 'border-t', 'grid']))
    expect(bar.classes().join(' ')).toContain('bg-[var(--color-bar-bg)]')
    expect(bar.classes().join(' ')).toContain('border-[var(--color-bar-line)]')
    expect(bar.attributes('data-mode')).toBe('normal')
    expect(bar.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()).toBe('5')
    expect(bar.find('[data-testid="bar-download"]').text()).toContain('모두 받기')
    expect(bar.find('[data-testid="dc-clear-all"]').exists()).toBe(true)
    expect(bar.find('[data-testid="dc-auto-save"]').exists()).toBe(false) // autoOn 이 아니면 없다
    expect(bar.classes()).toEqual(expect.arrayContaining(['sm:-mx-6']))
    expect(bar.get('[data-testid="dc-clear-all"]').classes().join(' ')).toContain('--color-bar-danger')
    expect(bar.get('[data-testid="dc-clear-all"]').classes().join(' ')).not.toMatch(/(^| )opacity-/)
    expect(bar.get('[data-testid="select-all"] .dc-label').classes()).toEqual(expect.arrayContaining(['text-sm', 'font-bold']))
    const html = w.html()
    expect(html.indexOf('data-testid="unified-list"')).toBeLessThan(html.indexOf('data-testid="pc-bottom-bar"'))
    w.unmount()
  })
  it('빈 목록이면 바가 없다', () => {
    const w = mk({ files: [], texts: [] })
    expect(w.find('[data-testid="pc-bottom-bar"]').exists()).toBe(false)
    w.unmount()
  })
  it('[전체 선택]을 누르면 전부 선택된 선택 칸으로 바뀐다: n/N, 받기 n, 삭제 n, 선택 해제', async () => {
    const w = mk()
    await w.get('[data-testid="select-all"]').trigger('click')
    const bar = w.get('[data-testid="pc-bottom-bar"]')
    expect(bar.attributes('data-mode')).toBe('selecting')
    expect(bar.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()).toBe('5/5')
    expect(bar.get('[data-testid="bar-download"]').text()).toContain('받기')
    expect(bar.get('[data-testid="bar-download"] [data-testid="dc-badge"]').text()).toBe('3')
    expect(bar.get('[data-testid="delete-selected"] [data-testid="dc-badge"]').text()).toBe('5')
    expect(bar.get('[data-testid="delete-selected"]').classes().join(' ')).toContain('--color-bar-danger')
    // 선택 중: 카드 안쪽으로 뜬 바(bottom-3, shadow-lg, 0 radius, 200ms 전환) + 왼쪽 "n개 선택" + 받기는 코랄 바탕
    expect(bar.classes()).toEqual(expect.arrayContaining(['sticky', 'bottom-3', 'shadow-lg', 'flex', 'transition-[margin,bottom,box-shadow]', 'duration-200', 'motion-reduce:transition-none']))
    expect(bar.classes()).not.toContain('sm:-mx-6')
    expect(bar.classes().join(' ')).not.toContain('rounded')
    expect(bar.get('[data-testid="bar-count"]').text()).toBe('5개 선택')
    expect(bar.get('[data-testid="bar-download"]').classes()).toEqual(expect.arrayContaining(['bg-primary', '!text-[#0B1F4D]']))
    expect(bar.get('[data-testid="select-all"] [data-testid="dc-badge"]').classes().join(' ')).toContain('text-[var(--color-bar-badge-text)]')
    expect(bar.find('[data-testid="dc-clear-all"]').exists()).toBe(false)
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(false) // 옛 선택 바는 PC 에서 안 쓴다
    await bar.get('[data-testid="bar-release"]').trigger('click')
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('normal')
    w.unmount()
  })
  it('행 본문을 누르면 선택 모드로 들어가며 그 행이 선택되고, 텍스트 행도 같다(전체 5개 중)', async () => {
    const w = mk()
    await w.findAll('[data-testid="text-entry"]')[0].trigger('click')
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('selecting')
    expect(w.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()).toBe('1/5')
    await w.findAll('.file-row').find((r) => r.attributes('data-testid') !== 'text-entry').trigger('click')
    expect(w.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()).toBe('2/5')
    w.unmount()
  })
  it('전체 선택은 파일+텍스트 전부, 삭제는 (파일 목록, 텍스트 id 목록)으로 넘긴다. 받기는 파일 수만', async () => {
    const onDel = vi.fn()
    const w = mk({ onDeleteSelected: onDel })
    await w.get('[data-testid="select-all"]').trigger('click')
    await w.get('[data-testid="delete-selected"]').trigger('click')
    expect(onDel).toHaveBeenCalledTimes(1)
    expect(onDel.mock.calls[0][0].map((f) => f.name)).toEqual(['f1.pdf', 'f2.pdf', 'f3.pdf'])
    expect(onDel.mock.calls[0][1]).toEqual(['t1', 't2'])
    w.unmount()
  })
  it('텍스트만 고르면 받기는 꺼지고 삭제는 켜진다', async () => {
    const w = mk()
    await w.findAll('[data-testid="text-entry"]')[1].trigger('click')
    expect(w.get('[data-testid="bar-download"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="delete-selected"]').attributes('disabled')).toBeUndefined()
    w.unmount()
  })
  it('편집은 행 탭으로 열리지 않는다(행 탭 = 선택)', async () => {
    const onEdit = vi.fn()
    const w = mk({ files: [{ ...files[0], name: 'a.docx' }], texts: [], onEditFile: onEdit })
    await w.get('[data-testid="file-name"]').trigger('click')
    expect(onEdit).not.toHaveBeenCalled()
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('selecting')
    w.unmount()
  })
})

describe('모바일 셸: 입력줄 바로 위 줄과 공유 탭 배지', () => {
  const shell = (props = {}) => mount(MobileShell, {
    props: { itemCount: 5, ...props },
    slots: { feed: () => h(FileGallery, { files, texts, roomId: 'r', mobile: true }) },
    global: { plugins: [i18n] }, attachTo: document.body
  })
  it('입력줄 위 줄(머리줄)은 없고, 행 탭으로 선택 모드에 들어가면 내비 자리가 선택 바로 바뀐다', async () => {
    const w = shell()
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.find('[data-testid="list-bar-slot"]').exists()).toBe(false)
    expect(w.find('[data-testid="file-list-bar"]').exists()).toBe(false)
    expect(w.find('[data-testid="pc-bottom-bar"]').exists()).toBe(false)
    await w.get('.file-row').trigger('click')
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.get('[data-testid="selection-bar-slot"] [data-testid="selection-bar"]').exists()).toBe(true)
    w.unmount()
  })
  it('공유 탭 아이콘에 전체 항목 수 숫자 배지', async () => {
    const w = shell({ itemCount: 5 })
    expect(w.get('[data-testid="nav-share-count"]').text()).toBe('5')
    w.unmount()
  })
})

describe('모바일: 아이콘 칸 점선 + 처음 한 번 안내 줄', () => {
  it('아이콘 칸에 점선 표시(선택 모드 전), 안내 줄은 2개 이상일 때만, ✕ 로 닫으면 기록', async () => {
    const { MOBILE_SELECT_KEY } = await import('../../utils/mobileSelectContext')
    const { ref, defineComponent, provide: prov } = await import('vue')
    const mode = ref(false)
    const Host = defineComponent({ setup() { prov(MOBILE_SELECT_KEY, { mode, barEl: ref(null) }); return () => h(FileGallery, { files, texts, roomId: 'r', mobile: true }) } })
    const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
    expect(w.get('[data-testid="select-tile"]').classes().join(' ')).not.toContain('border-dashed')
    expect(w.get('[data-testid="select-hint"]').classes().join(' ')).toContain('border-primary')
    expect(w.get('[data-testid="select-hint"]').text()).toContain('항목을 눌러 여러 개를 선택할 수 있어요')
    await w.get('[data-testid="select-hint-close"]').trigger('click')
    expect(w.find('[data-testid="select-hint"]').exists()).toBe(false)
    expect(localStorage.getItem('oap-select-hint-done')).toBe('true')
    w.unmount()
    const one = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
    expect(one.find('[data-testid="select-hint"]').exists()).toBe(false) // 기록돼 다시 안 뜬다
    one.unmount()
  })
  it('항목이 1개면 안내 줄이 없다', async () => {
    const { MOBILE_SELECT_KEY } = await import('../../utils/mobileSelectContext')
    const { ref, defineComponent, provide: prov } = await import('vue')
    const Host = defineComponent({ setup() { prov(MOBILE_SELECT_KEY, { mode: ref(false), barEl: ref(null) }); return () => h(FileGallery, { files: [files[0]], texts: [], roomId: 'r', mobile: true }) } })
    const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
    expect(w.find('[data-testid="select-hint"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('선택을 모두 풀면 선택 모드가 저절로 꺼진다', () => {
  it('PC 카드 바: 행 하나 선택 → 같은 행 다시 눌러 0개 → 일반 바로 돌아간다', async () => {
    const w = mk()
    const row = w.findAll('[data-testid="text-entry"]')[0]
    await row.trigger('click')
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('selecting')
    await w.findAll('[data-testid="text-entry"]')[0].trigger('click')
    await w.vm.$nextTick()
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('normal')
    w.unmount()
  })
  it('PC 카드 바: 전체 선택 → 다시 눌러 전체 해제해도 꺼진다', async () => {
    const w = mk()
    await w.get('[data-testid="select-all"]').trigger('click')
    await w.get('[data-testid="select-all"]').trigger('click')
    await w.vm.$nextTick()
    expect(w.get('[data-testid="pc-bottom-bar"]').attributes('data-mode')).toBe('normal')
    w.unmount()
  })
  it('모바일 셸: 행 선택 → 다시 눌러 0개 → 선택 바가 사라진다', async () => {
    const w = mount(MobileShell, {
      props: { itemCount: 5 },
      slots: { feed: () => h(FileGallery, { files, texts, roomId: 'r', mobile: true }) },
      global: { plugins: [i18n] }, attachTo: document.body
    })
    await w.vm.$nextTick(); await w.vm.$nextTick()
    await w.get('.file-row').trigger('click')
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(true)
    await w.get('.file-row').trigger('click')
    await w.vm.$nextTick(); await w.vm.$nextTick()
    expect(w.find('[data-testid="selection-bar"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('전체 선택 뱃지: 잠금 파일은 세지 않는다', () => {
  const lockedFile = { name: 'lk.pdf', size: 1000, type: 'application/pdf', roomId: 'r', created: 500, url: 'http://x/lk', locked: true }
  const mixed = [files[0], files[1], lockedFile]
  const oneText = [texts[0]]
  const badge = (w) => w.get('[data-testid="select-all"] [data-testid="dc-badge"]').text()
  it('같은 네트워크: 일반 2 + 잠금 1 + 텍스트 1 이면 뱃지는 3', () => {
    const w = mk({ files: mixed, texts: oneText })
    expect(badge(w)).toBe('3')
    w.unmount()
  })
  it('같은 네트워크: 위 상황에서 전체 선택을 누르면 3/3', async () => {
    const w = mk({ files: mixed, texts: oneText })
    await w.get('[data-testid="select-all"]').trigger('click')
    expect(badge(w)).toBe('3/3')
    w.unmount()
  })
  it('1:1 비공개 방: 같은 구성이면 잠금 파일도 세어 뱃지는 4', () => {
    const w = mk({ files: mixed, texts: oneText, scope: 'prv:' + 'a'.repeat(24) })
    expect(badge(w)).toBe('4')
    w.unmount()
  })
  it('같은 네트워크: 잠금 파일 1개뿐이면 뱃지 없음, 전체 선택 버튼 disabled', () => {
    const w = mk({ files: [lockedFile], texts: [] })
    expect(w.find('[data-testid="select-all"] [data-testid="dc-badge"]').exists()).toBe(false)
    expect(w.get('[data-testid="select-all"]').attributes('disabled')).toBeDefined()
    w.unmount()
  })
})
