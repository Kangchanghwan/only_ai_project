import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'
import { mount } from '@vue/test-utils'
import DownloadControls from './DownloadControls.vue'
import i18n from '../../i18n/index.js'

const mountOptions = { global: { plugins: [i18n] } }

function mountControls(props = {}) {
  return mount(DownloadControls, {
    props: { selectedCount: 2, totalCount: 3, allSelected: false, ...props },
    ...mountOptions
  })
}

describe('DownloadControls.vue - 하단 고정 레이아웃 (자동 저장 불가 환경)', () => {
  it('루트는 화면 하단에 떠 있는 4열 카드형 그리드다', () => {
    const root = mountControls().element
    expect(root.className).toContain('fixed')
    expect(root.className).toContain('rounded-none')
    expect(root.className).toContain('z-40')
    expect(root.className).toContain('grid-cols-4')
  })

  it('버튼 4개(전체선택/다운로드/선택삭제/초기화)를 렌더링하고 다중 QR 버튼은 없다', () => {
    const wrapper = mountControls()
    expect(wrapper.findAll('button')).toHaveLength(4)
    expect(wrapper.find('[data-testid="multi-qr"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="dc-auto-save"]').exists()).toBe(false)
  })

  it('선택이 없으면 전체 선택과 저장소 초기화 2개만 그린다', () => {
    const wrapper = mountControls({ selectedCount: 0 })
    expect(wrapper.findAll('button')).toHaveLength(2)
    expect(wrapper.find('[data-testid="select-all"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delete-selected"]').exists()).toBe(false)
    expect(wrapper.element.className).toContain('grid-cols-2')
  })

  it('select-all의 aria-pressed는 전부 선택됐을 때만 true다', () => {
    expect(mountControls({ allSelected: true }).find('[data-testid="select-all"]').attributes('aria-pressed')).toBe('true')
    expect(mountControls({ allSelected: false }).find('[data-testid="select-all"]').attributes('aria-pressed')).toBe('false')
  })

  it('전체 선택 버튼 클릭 시 toggle-select-all을 emit한다', async () => {
    const wrapper = mountControls()
    await wrapper.findAll('button')[0].trigger('click')
    expect(wrapper.emitted('toggle-select-all')).toBeTruthy()
  })

  it('선택된 파일이 있으면 다운로드/선택삭제 버튼 클릭 시 각각의 이벤트를 emit한다', async () => {
    const wrapper = mountControls({ selectedCount: 2 })
    const buttons = wrapper.findAll('button')
    await buttons[1].trigger('click')
    expect(wrapper.emitted('download-parallel')).toBeTruthy()
    await buttons[2].trigger('click')
    expect(wrapper.emitted('delete-selected')).toBeTruthy()
  })

  it('저장소 초기화 버튼 클릭 시 clear-storage를 emit한다', async () => {
    const wrapper = mountControls()
    await wrapper.findAll('button')[3].trigger('click')
    expect(wrapper.emitted('clear-storage')).toBeTruthy()
  })

  it('모든 버튼은 dc-btn, 라벨은 dc-label이다', () => {
    const wrapper = mountControls()
    expect(wrapper.findAll('button').every((b) => b.classes().includes('dc-btn'))).toBe(true)
    expect(wrapper.findAll('.dc-label')).toHaveLength(4)
  })
})

describe('DownloadControls.vue - PC 자동 저장 버튼', () => {
  const fakeRf = (over = {}) => ({
    usable: true,
    available: ref(true),
    state: ref('idle'),
    done: ref(0),
    failed: ref(0),
    start: vi.fn(),
    stop: vi.fn(),
    ...over
  })
  const mountWith = (rf, props = {}) =>
    mount(DownloadControls, {
      props: { selectedCount: 0, totalCount: 3, ...props },
      global: { plugins: [i18n], provide: rf ? { [RECEIVE_FOLDER_KEY]: rf } : {} }
    })
  const badgeOf = (w) => w.find('[data-testid="dc-auto-save"] [data-testid="dc-badge"]')

  it('사용 가능하면 선택이 없어도 보이고, 누르면 start 를 부른다', async () => {
    const rf = fakeRf()
    const w = mountWith(rf)
    const btn = w.find('[data-testid="dc-auto-save"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('자동 저장')
    expect(btn.attributes('disabled')).toBeUndefined()
    expect(w.element.className).toContain('grid-cols-3')
    await btn.trigger('click')
    expect(rf.start).toHaveBeenCalledTimes(1)
    expect(rf.stop).not.toHaveBeenCalled()
    expect(badgeOf(w).exists()).toBe(false)
  })

  it('선택이 있으면 받기 다음, 선택 삭제 앞에 놓이고 multi-qr 은 없다', () => {
    const w = mountWith(fakeRf(), { selectedCount: 2 })
    const ids = w.findAll('button').map((b) => b.attributes('data-testid') || '')
    expect(ids.indexOf('dc-auto-save')).toBe(2)
    expect(ids.indexOf('delete-selected')).toBe(3)
    expect(w.find('[data-testid="multi-qr"]').exists()).toBe(false)
  })

  it('폴더 선택 API 가 없거나(usable=false) provide 가 없으면 보이지 않는다', () => {
    expect(mountWith(fakeRf({ usable: false })).find('[data-testid="dc-auto-save"]').exists()).toBe(false)
    expect(mountWith(null).find('[data-testid="dc-auto-save"]').exists()).toBe(false)
  })

  it('불가한 방(global)이면 disabled 이고 이유가 title 에 나오며 누르지 못한다', async () => {
    const rf = fakeRf({ available: ref(false) })
    const w = mountWith(rf, { scope: 'global' })
    const btn = w.find('[data-testid="dc-auto-save"]')
    expect(btn.attributes('disabled')).toBeDefined()
    expect(btn.attributes('title')).toBe('모르는 사람도 보는 방이라 쓸 수 없어요. 같은 네트워크에서 써 주세요.')
    await btn.trigger('click')
    expect(rf.start).not.toHaveBeenCalled()
  })

  it('받는 중에는 라벨이 저장 중, 배지는 저장 개수, 누르면 stop', async () => {
    const rf = fakeRf({ state: ref('running'), done: ref(5), failed: ref(0) })
    const w = mountWith(rf)
    const btn = w.find('[data-testid="dc-auto-save"]')
    expect(btn.text()).toContain('저장 중')
    expect(btn.attributes('disabled')).toBeUndefined()
    expect(badgeOf(w).text()).toBe('5')
    expect(badgeOf(w).classes()).toContain('bg-ink')
    expect(badgeOf(w).classes()).not.toContain('bg-danger')
    expect(btn.attributes('title')).toBe('저장 5개 · 실패 0개 · 누르면 그만 받아요')
    expect(btn.find('.sr-only').text()).toContain('저장 5개 · 실패 0개 · 누르면 그만 받아요')
    await btn.trigger('click')
    expect(rf.stop).toHaveBeenCalledTimes(1)
    expect(rf.start).not.toHaveBeenCalled()
  })

  it('받는 중 실패가 있으면 배지가 빨간색(bg-danger)이다', () => {
    const w = mountWith(fakeRf({ state: ref('running'), done: ref(5), failed: ref(2) }))
    expect(badgeOf(w).classes()).toContain('bg-danger')
    expect(w.find('[data-testid="dc-auto-save"]').attributes('title')).toBe('저장 5개 · 실패 2개 · 누르면 그만 받아요')
  })

  it('저장한 개수가 0이면 받는 중이어도 배지가 없다', () => {
    expect(badgeOf(mountWith(fakeRf({ state: ref('running') }))).exists()).toBe(false)
  })

  it('받는 중에는 방 범위가 불가로 바뀌어도(available=false) 그만 받기는 누를 수 있다', async () => {
    const rf = fakeRf({ state: ref('running'), available: ref(false) })
    const w = mountWith(rf)
    await w.find('[data-testid="dc-auto-save"]').trigger('click')
    expect(rf.stop).toHaveBeenCalledTimes(1)
  })
})

describe('DownloadControls.vue - 방 (privateMode)', () => {
  it('모두 선택·받기·선택 삭제 3개만 보이고 3열 그리드다 (QR·비우기 없음)', () => {
    const wrapper = mountControls({ privateMode: true })
    expect(wrapper.findAll('button')).toHaveLength(3)
    expect(wrapper.find('[data-testid="select-all"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="delete-selected"]').exists()).toBe(true)
    expect(wrapper.element.className).toContain('grid-cols-3')
    expect(wrapper.element.className).not.toContain('grid-cols-5')
    expect(wrapper.text()).not.toContain('QR')
  })

  it('방에서도 선택한 파일 받기를 누르면 download-parallel을 보낸다', async () => {
    const wrapper = mountControls({ privateMode: true, selectedCount: 2 })
    const btn = wrapper.findAll('button').find((b) => b.text().includes('(2)') && !b.attributes('data-testid'))
    await btn.trigger('click')
    expect(wrapper.emitted('download-parallel')).toHaveLength(1)
  })

  it('선택이 있으면 선택 삭제가 켜지고 누르면 delete-selected를 보낸다', async () => {
    const wrapper = mountControls({ privateMode: true, selectedCount: 2 })
    const del = wrapper.find('[data-testid="delete-selected"]')
    expect(del.attributes('disabled')).toBeUndefined()
    await del.trigger('click')
    expect(wrapper.emitted('delete-selected')).toHaveLength(1)
  })
})
