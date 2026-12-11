import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, nextTick } from 'vue'
import TextShareBox from '../../components/items/TextShareBox.vue'
import DownloadControls from '../../components/items/DownloadControls.vue'
import i18n from '../../i18n/index.js'
import { FOLDER_SHARE_KEY } from '../../utils/folderShareContext'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'
import { NEW_MARKS_KEY, NEW_MARKS_TTL_MS, _setNewMarksClock, _resetNewMarks } from './useNewMarks'

const stubs = { FileCard: true, LockedFileCard: true, DownloadControls: true, TransferProgress: true, LockChip: true, PasteSection: true, LockBar: true }
const share = () => ({
  enabled: ref(true), state: ref('idle'), pending: ref(null), error: ref(''), count: ref(0),
  scopeAvailability: () => 'ok', begin: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), isMine: () => false
})
const mountBox = () => mount(TextShareBox, { props: { scope: 'ip' }, global: { plugins: [i18n], stubs, provide: { [FOLDER_SHARE_KEY]: share() } } })
const fakeRf = (over = {}) => ({ usable: true, available: ref(true), state: ref('idle'), done: ref(0), failed: ref(0), start: vi.fn(), stop: vi.fn(), ...over })
const mountDc = (rf) => mount(DownloadControls, { props: { selectedCount: 0, totalCount: 3 }, global: { plugins: [i18n], provide: { [RECEIVE_FOLDER_KEY]: rf } } })
const mark = (w, tid) => w.find(`[data-testid="${tid}"] [data-testid="new-mark"]`)

let now
beforeEach(() => {
  localStorage.clear()
  now = 1_700_000_000_000
  _setNewMarksClock(() => now)
  _resetNewMarks()
})
afterEach(() => { vi.restoreAllMocks(); _setNewMarksClock(null) })

describe('N 배지: 폴더 공유 ▾', () => {
  it('처음엔 보이고 firstShownAt 이 기록된다, 문구는 sr-only', () => {
    const w = mountBox()
    const m = mark(w, 'folder-menu-toggle')
    expect(m.exists()).toBe(true)
    expect(m.text()).toBe('N')
    expect(m.attributes('aria-hidden')).toBe('true')
    expect(w.find('[data-testid="folder-menu-toggle"] .sr-only').text()).toBe('새 기능')
    expect(JSON.parse(localStorage.getItem(NEW_MARKS_KEY)).firstShownAt).toBe(now)
  })
  it('▾ 를 열면 사라지고 새로고침 후에도 안 보인다', async () => {
    const w = mountBox()
    await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
    expect(mark(w, 'folder-menu-toggle').exists()).toBe(false)
    expect(JSON.parse(localStorage.getItem(NEW_MARKS_KEY)).seen.folderMenu).toBe(true)
    _resetNewMarks()
    expect(mark(mountBox(), 'folder-menu-toggle').exists()).toBe(false)
  })
  it('14일이 지나면 사라진다 (13일 23시간은 보임)', () => {
    mountBox()
    now += NEW_MARKS_TTL_MS - 3600_000
    expect(mark(mountBox(), 'folder-menu-toggle').exists()).toBe(true)
    now += 3600_000
    expect(mark(mountBox(), 'folder-menu-toggle').exists()).toBe(false)
  })
})

describe('N 배지: 자동 저장', () => {
  it('보이고, 누르면(시작) 사라진다', async () => {
    const rf = fakeRf()
    const w = mountDc(rf)
    expect(mark(w, 'dc-auto-save').exists()).toBe(true)
    await w.find('[data-testid="dc-auto-save"]').trigger('click')
    expect(rf.start).toHaveBeenCalled()
    expect(mark(w, 'dc-auto-save').exists()).toBe(false)
    _resetNewMarks()
    expect(mark(mountDc(fakeRf()), 'dc-auto-save').exists()).toBe(false)
  })
  it('받는 중에는 N 대신 저장 개수 배지', () => {
    const w = mountDc(fakeRf({ state: ref('running'), done: ref(3) }))
    expect(mark(w, 'dc-auto-save').exists()).toBe(false)
    expect(w.find('[data-testid="dc-auto-save"] [data-testid="dc-badge"]').text()).toBe('3')
  })
  it('14일이 지나면 사라진다', () => {
    mountDc(fakeRf())
    now += NEW_MARKS_TTL_MS
    expect(mark(mountDc(fakeRf()), 'dc-auto-save').exists()).toBe(false)
  })
})

describe('localStorage 예외', () => {
  it('읽기·쓰기가 던져도 렌더되고 클릭 시 사라진다', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('x') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('x') })
    _resetNewMarks()
    const w = mountBox()
    expect(mark(w, 'folder-menu-toggle').exists()).toBe(true)
    await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
    await nextTick()
    expect(mark(w, 'folder-menu-toggle').exists()).toBe(false)
  })
})
