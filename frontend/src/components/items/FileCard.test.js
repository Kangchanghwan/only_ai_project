import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, DOMWrapper } from '@vue/test-utils'

// t()가 키를 그대로 반환하도록 mock — room.qrShareTitle처럼 로케일 파일에
// 실제 값이 없는(사전 존재하는 gap, 이번 작업 범위 밖) 키가 섞여 있어도
// 테스트가 실제 번역 문자열에 의존하지 않도록 한다 (AppHeader.test.js와 동일한 패턴).
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal()),
  useI18n: () => ({ t: (key) => key })
}))

import FileCard from './FileCard.vue'

const file = {
  name: 'photo.png',
  roomId: 'room-shared',
  url: 'https://example.com/photo.png',
  size: 12345,
  created: '2026-01-01T00:00:00.000Z'
}

const stubs = {
  FileQRCodeModal: {
    name: 'FileQRCodeModal',
    props: ['file', 'isOpen'],
    template: '<div class="qr-modal-stub" />'
  }
}

let wrapper

afterEach(() => {
  wrapper?.unmount()
})

function mountCard(props = {}) {
  wrapper = mount(FileCard, {
    props: { file, isSelected: false, ...props },
    global: { stubs }
  })
  return wrapper
}

// 액션 시트는 Teleport로 document.body에 직접 렌더링되므로 wrapper.find()로는 찾을 수 없다
// (wrapper.find는 마운트된 컴포넌트 자신의 DOM 서브트리 안에서만 검색한다).
// document.body를 직접 쿼리하고 DOMWrapper로 감싸서 VTU의 find/trigger API를 그대로 사용한다.
function findSheet() {
  const el = document.body.querySelector('.file-actions-sheet')
  return el ? new DOMWrapper(el) : null
}

describe('FileCard.vue - 받기(primary)와 더보기(secondary)', () => {
  it('행 전체 클릭으로 복사하지 않고, 받기 버튼은 항상 보이며 44px 터치 영역을 가진다', async () => {
    const wrapper = mountCard()
    await wrapper.find('.file-row').trigger('click')
    expect(wrapper.emitted('copy-image')).toBeFalsy()
    const receive = wrapper.find('[data-testid="file-receive"]')
    expect(receive.classes()).toContain('min-h-[44px]')
    await receive.trigger('click')
    expect(wrapper.emitted('download-file')[0]).toEqual([file])
  })

  it('2행은 "보낸 사람 · 용량 · 시간"이며 시간은 한 번만 나온다', () => {
    const wrapper = mountCard()
    const meta = wrapper.find('[data-testid="file-meta"]')
    expect(meta.exists()).toBe(true)
    expect(meta.findAll('span.whitespace-nowrap')).toHaveLength(2)
  })

  it('모바일에서도 한 줄 행: 줄바꿈 클래스 없음, 이름·메타 truncate, 액션은 shrink-0이다', () => {
    const wrapper = mountCard()
    const meta = wrapper.find('[data-testid="file-meta"]')
    expect(meta.classes()).toContain('truncate')
    expect(wrapper.find('[data-testid="file-name"]').classes()).toContain('truncate')
    expect(wrapper.find('[data-testid="file-name"]').attributes('title')).toBeTruthy()
    expect(meta.classes()).toContain('overflow-hidden')
    expect(wrapper.find('.file-row').classes()).not.toContain('flex-wrap')
    expect(wrapper.find('.file-row').classes()).toContain('flex-nowrap')
    expect(wrapper.find('.file-actions').classes()).toContain('shrink-0')
    expect(meta.classes()).toContain('min-w-0')
    expect(wrapper.find('[data-testid="file-receive"]').classes()).toContain('shrink-0')
    expect(wrapper.find('.more-btn').classes()).toContain('shrink-0')
  })
})

describe('FileCard.vue - 더보기 메뉴', () => {
  beforeEach(() => {
    mountCard()
  })

  it('더보기 트리거는 모든 폭에서 보이며 44px(w-11 h-11)이다', () => {
    const trigger = wrapper.find('[aria-label="file.moreActions"]')
    expect(trigger.exists()).toBe(true)
    expect(trigger.classes()).toContain('w-11')
    expect(trigger.classes()).toContain('h-11')
    expect(trigger.classes()).not.toContain('sm:hidden')
  })

  it('더보기 버튼 클릭 시 액션 시트가 열린다', async () => {
    expect(findSheet()).toBe(null)
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    expect(findSheet()).not.toBe(null)
  })

  it('시트에서 다운로드 클릭 시 download-file을 emit하고 시트가 닫힌다', async () => {
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    await findSheet().find('.sheet-download').trigger('click')
    expect(wrapper.emitted('download-file')).toBeTruthy()
    expect(wrapper.emitted('download-file')[0]).toEqual([file])
    expect(findSheet()).toBe(null)
  })

  it('시트에서 삭제 클릭 시 delete-file을 emit하고 시트가 닫힌다', async () => {
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    await findSheet().find('.sheet-delete').trigger('click')
    expect(wrapper.emitted('delete-file')).toBeTruthy()
    expect(wrapper.emitted('delete-file')[0]).toEqual([file])
    expect(findSheet()).toBe(null)
  })

  it('시트에서 QR 코드 클릭 시 QR 모달이 열리고 시트가 닫힌다', async () => {
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    await findSheet().find('.sheet-qr').trigger('click')
    const modal = wrapper.findComponent({ name: 'FileQRCodeModal' })
    expect(modal.props('isOpen')).toBe(true)
    expect(findSheet()).toBe(null)
  })

  it('파일 QR을 열 때 qr_open(file) 이벤트를 보낸다', async () => {
    window.gtag = vi.fn()
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    await findSheet().find('.sheet-qr').trigger('click')
    expect(window.gtag).toHaveBeenCalledWith('event', 'qr_open', { qr_type: 'file' })
    delete window.gtag
  })

  it('배경 클릭 시 아무 이벤트도 emit하지 않고 시트만 닫힌다', async () => {
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    await findSheet().trigger('click')
    expect(findSheet()).toBe(null)
    expect(wrapper.emitted('download-file')).toBeFalsy()
    expect(wrapper.emitted('delete-file')).toBeFalsy()
  })
})

describe('FileCard 행 눌러 선택 (체크박스 없음)', () => {
  it('행은 role 없이, 화면에 안 보이는 진짜 체크박스를 첫 자식으로 가진다', () => {
    mountCard()
    const row = wrapper.find('.file-row')
    expect(row.attributes('role')).toBeUndefined()
    expect(row.attributes('aria-checked')).toBeUndefined()
    expect(row.attributes('tabindex')).toBeUndefined()
    expect(row.attributes('data-selected')).toBeUndefined()
    const box = wrapper.find('[data-testid="row-select"]')
    expect(box.element.tagName).toBe('INPUT')
    expect(box.classes()).toContain('sr-only')
    expect(box.element.checked).toBe(false)
    expect(box.attributes('aria-label')).toBe('file.selectFile')
    expect(row.element.firstElementChild).toBe(box.element)
    expect(wrapper.find('[data-testid="select-thumb"]').exists()).toBe(false)
  })
  it('행을 누르면 toggle-selection을 보낸다', async () => {
    mountCard()
    await wrapper.find('.file-row').trigger('click')
    expect(wrapper.emitted('toggle-selection')[0][0]).toMatchObject({ name: 'photo.png' })
  })
  it('받기·더보기 버튼은 선택을 바꾸지 않는다', async () => {
    mountCard()
    await wrapper.find('.download-btn').trigger('click')
    await wrapper.find('.more-btn').trigger('click')
    expect(wrapper.emitted('toggle-selection')).toBeUndefined()
  })
  it('받기 버튼 안쪽 아이콘이 클릭 도중 떼어져도 선택을 바꾸지 않는다', async () => {
    mountCard()
    const btn = wrapper.find('.download-btn').element
    const icon = btn.querySelector('svg')
    btn.addEventListener('click', () => icon.remove()) // 다시 그리기로 아이콘이 사라지는 상황
    await new Promise((r) => setTimeout(r, 20)) // Vue는 같은 ms에 붙은 핸들러를 건너뛴다
    icon.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('toggle-selection')).toBeUndefined()
  })
  it('체크박스 change는 toggle-selection을 정확히 한 번 보낸다', async () => {
    mountCard()
    await wrapper.find('[data-testid="row-select"]').trigger('change')
    expect(wrapper.emitted('toggle-selection')).toHaveLength(1)
  })
  it('체크박스를 직접 눌러도(click 버블링) 두 번 토글되지 않는다', async () => {
    mountCard()
    await wrapper.find('[data-testid="row-select"]').trigger('click')
    expect(wrapper.emitted('toggle-selection')).toBeUndefined()
  })
  it('체크박스에서 Enter로도 선택한다', async () => {
    mountCard()
    await wrapper.find('[data-testid="row-select"]').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('toggle-selection')).toHaveLength(1)
  })
  it('선택되면 테두리만 두껍게·체크박스 checked·data-selected=true', () => {
    mountCard({ isSelected: true })
    const row = wrapper.find('.file-row')
    expect(wrapper.find('[data-testid="row-select"]').element.checked).toBe(true)
    expect(row.attributes('data-selected')).toBe('true')
    expect(row.classes()).not.toContain('bg-tint')
    expect(row.classes()).toContain('file-row-selected')
    expect(row.classes()).toContain('border-ink')
    expect(wrapper.find('[data-testid="select-thumb"]').exists()).toBe(false)
    expect(wrapper.find('img').exists()).toBe(true)
  })
})

describe('수정(편집기) 진입', () => {
  const doc = { ...file, name: 'Report.DOCX' }
  const setPhone = (v) => {
    window.matchMedia = (q) => ({ matches: v && q.includes('coarse'), addEventListener() {}, removeEventListener() {} })
    Object.defineProperty(window, 'screen', { value: { width: v ? 390 : 1440, height: v ? 844 : 900 }, configurable: true })
  }
  afterEach(() => { setPhone(false) })

  it('대상 확장자여도 이름(행 본문)을 누르면 편집이 열리지 않고 행 탭(선택)으로만 동작한다', async () => {
    setPhone(false)
    mountCard({ file: doc })
    await wrapper.get('[data-testid="file-name"]').trigger('click')
    expect(wrapper.emitted('edit-file')).toBeUndefined()
    expect(wrapper.emitted('toggle-selection')).toHaveLength(1)
  })
  it('대상이 아니면 지금 동작 그대로 (선택 토글)', async () => {
    setPhone(false)
    mountCard({ file: { ...doc, name: 'notes.txt' } })
    await wrapper.get('[data-testid="file-name"]').trigger('click')
    expect(wrapper.emitted('edit-file')).toBeUndefined()
  })
  it('폰에서는 이름을 눌러도 edit-file 이 없다', async () => {
    setPhone(true)
    mountCard({ file: doc })
    await wrapper.get('[data-testid="file-name"]').trigger('click')
    expect(wrapper.emitted('edit-file')).toBeUndefined()
  })
  it('⋯ 메뉴: 대상이면 "수정"이 다운로드 위에 있고, edit-file 을 낸다', async () => {
    setPhone(false)
    mountCard({ file: doc })
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    const sheet = findSheet()
    const buttons = [...sheet.element.querySelectorAll('button')].map((b) => b.className)
    const iEdit = buttons.findIndex((c) => c.includes('sheet-edit'))
    const iDl = buttons.findIndex((c) => c.includes('sheet-download'))
    expect(iEdit).toBeGreaterThanOrEqual(0)
    expect(iEdit).toBeLessThan(iDl)
    await sheet.find('.sheet-edit').trigger('click')
    expect(wrapper.emitted('edit-file')).toHaveLength(1)
  })
  it('⋯ 메뉴: 폰에서도 한글·오피스는 "수정"이 있고(텍스트 모드), 대상이 아니면 없다', async () => {
    setPhone(true)
    mountCard({ file: doc })
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    expect(findSheet().find('.sheet-edit').exists()).toBe(true)
    wrapper.unmount()
    setPhone(false)
    mountCard({ file: { ...doc, name: 'notes.txt' } })
    await wrapper.find('[aria-label="file.moreActions"]').trigger('click')
    expect(findSheet().find('.sheet-edit').exists()).toBe(false)
  })
})
