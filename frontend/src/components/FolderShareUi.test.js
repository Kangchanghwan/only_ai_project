import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import TextShareBox from './TextShareBox.vue'
import FileGallery from './FileGallery.vue'
import i18n from '../i18n/index.js'
import { FOLDER_SHARE_KEY } from '../utils/folderShareContext'
import ko from '../i18n/locales/ko.json'

const stubs = { FileCard: true, LockedFileCard: true, DownloadControls: true, TransferProgress: true, MultiFileQRCodeModal: true, LockChip: true, PasteSection: true, LockBar: true }

const fakeShare = (over = {}) => ({
  enabled: ref(true),
  state: ref('idle'),
  pending: ref(null),
  error: ref(''),
  count: ref(0),
  scopeAvailability: (scope) => (scope === 'ip' ? 'ok' : scope === 'global' ? 'global' : 'private'),
  begin: vi.fn(),
  cancel: vi.fn(),
  confirm: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  isMine: () => false,
  reconnectPermission: vi.fn(),
  discardForeign: vi.fn(),
  ...over
})
const mountBox = (share, scope = 'ip') =>
  mount(TextShareBox, { props: { scope }, global: { plugins: [i18n], stubs, provide: share ? { [FOLDER_SHARE_KEY]: share } : {} } })

describe('보내기 상자 ▾ 메뉴 노출 조건', () => {
  it('폴더 공유 컨텍스트가 없으면(플래그 꺼짐/미지원 환경) 기존 버튼 그대로, ▾ 없음', () => {
    const w = mountBox(null)
    expect(w.find('[data-testid="choose-files"]').exists()).toBe(true)
    expect(w.find('[data-testid="folder-menu-toggle"]').exists()).toBe(false)
  })

  it('enabled=false(백엔드 미지원·Safari 등)이면 ▾ 없음', () => {
    const w = mountBox(fakeShare({ enabled: ref(false) }))
    expect(w.find('[data-testid="folder-menu-toggle"]').exists()).toBe(false)
    expect(w.find('[data-testid="choose-files"]').exists()).toBe(true)
  })

  it('ip 방에서 켜져 있으면 ▾ 가 붙고 메뉴에 두 항목이 있다', async () => {
    const share = fakeShare()
    const w = mountBox(share)
    await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
    expect(w.find('[data-testid="folder-menu-files"]').text()).toBe(ko.file.chooseFiles)
    const item = w.find('[data-testid="folder-menu-folder"]')
    expect(item.text()).toBe('폴더 공유 (실험)')
    expect(item.attributes('disabled')).toBeUndefined()
    await item.trigger('click')
    expect(share.begin).toHaveBeenCalledTimes(1)
  })

  it('global 방에서는 항목이 비활성이고 이유가 나온다', async () => {
    const share = fakeShare()
    const w = mountBox(share, 'global')
    await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
    expect(w.find('[data-testid="folder-menu-folder"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-testid="folder-menu-reason"]').text()).toBe('모르는 사람도 보는 방이라 쓸 수 없어요. 같은 네트워크에서 써 주세요.')
    await w.find('[data-testid="folder-menu-folder"]').trigger('click')
    expect(share.begin).not.toHaveBeenCalled()
  })

  it('1:1·그룹(prv) 방에서는 같은 네트워크 탭 안내', async () => {
    const w = mountBox(fakeShare(), 'prv:abc')
    await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
    expect(w.find('[data-testid="folder-menu-reason"]').text()).toBe('같은 네트워크 탭에서 쓸 수 있어요')
  })
})

describe('FileGallery 공유 전 확인 묶음과 내 폴더 테두리', () => {
  const pending = { name: 'docs', count: 12, bytes: 3 * 1024 * 1024, excluded: 3, excludedNames: ['.env', 'a.tmp'], overLimit: false, empty: false, quotaExceeded: false, quotaLeft: null,
    recent: [{ relPath: 'a.txt', name: 'a.txt', size: 10 }, { relPath: 'b.txt', name: 'b.txt', size: 20 }] }
  const mountGallery = (share, files = []) =>
    mount(FileGallery, { props: { files, roomId: 'r' }, global: { plugins: [i18n], stubs, provide: { [FOLDER_SHARE_KEY]: share } } })

  it('pending 이면 목록 맨 위에 점선 묶음이 나오고 [공유 시작]/[취소]가 동작한다', async () => {
    const share = fakeShare({ state: ref('pending'), pending: ref(pending) })
    const w = mountGallery(share, [{ name: 'x', roomId: 'r', url: 'u', size: 1, created: '2026-01-01T00:00:00.000Z' }])
    const list = w.find('[data-testid="unified-list"]')
    expect(list.element.firstElementChild.getAttribute('data-testid')).toBe('folder-pending')
    expect(w.find('[data-testid="folder-pending-title"]').text()).toBe('docs · 공유 전 확인')
    expect(w.find('[data-testid="folder-pending-summary"]').text()).toContain('12개 · 3.0 MB')
    expect(w.find('[data-testid="folder-pending-summary"]').text()).toContain('자동 제외 3개 (.env, a.tmp)')
    expect(w.findAll('[data-testid="folder-pending-row"]')).toHaveLength(2)
    await w.find('[data-testid="folder-pending-start"]').trigger('click')
    expect(share.confirm).toHaveBeenCalled()
    await w.find('[data-testid="folder-pending-cancel"]').trigger('click')
    expect(share.cancel).toHaveBeenCalled()
  })

  it('1,000개 초과면 시작 버튼이 비활성이고 안내가 나온다', () => {
    const share = fakeShare({ state: ref('pending'), pending: ref({ ...pending, overLimit: true }) })
    const w = mountGallery(share)
    expect(w.find('[data-testid="folder-pending-start"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-testid="folder-pending-toomany"]').exists()).toBe(true)
  })

  it('공유 시작 전에는 묶음이 없다', () => {
    const w = mountGallery(fakeShare())
    expect(w.find('[data-testid="folder-pending"]').exists()).toBe(false)
  })

  const mineFiles = [{ name: 's1', roomId: 'r', url: 'u', size: 1, created: '2026-01-02T00:00:00.000Z', folder: { id: 'F1', path: ['docs'], root: 'docs', status: 'live' } }]

  it('내 폴더 테두리: ⋯ 메뉴(일시정지·공유 중지)와 탭 경고 줄', async () => {
    const share = fakeShare({ state: ref('live'), isMine: (id) => id === 'F1', count: ref(1) })
    const w = mountGallery(share, mineFiles)
    expect(w.find('[data-testid="folder-frame-tabwarn"]').text()).toBe('이 탭을 닫으면 공유가 멈춰요')
    await w.find('[data-testid="folder-frame-more-menu"]').trigger('click')
    await w.find('[data-testid="folder-menu-pause"]').trigger('click')
    expect(share.pause).toHaveBeenCalled()
    await w.find('[data-testid="folder-frame-more-menu"]').trigger('click')
    window.confirm = vi.fn(() => true)
    await w.find('[data-testid="folder-menu-stop"]').trigger('click')
    expect(window.confirm).toHaveBeenCalledWith('올린 파일 1개도 방에서 지워져요. 공유를 중지할까요?')
    expect(share.stop).toHaveBeenCalled()
  })

  it('다른 사람의 폴더에는 ⋯ 메뉴와 경고 줄이 없다', () => {
    const w = mountGallery(fakeShare({ state: ref('live') }), mineFiles)
    expect(w.find('[data-testid="folder-frame-more-menu"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-frame-tabwarn"]').exists()).toBe(false)
  })

  it('다시 연결이 필요하면 상태 자리에 버튼이 나온다', async () => {
    const share = fakeShare({ state: ref('needsPermission'), isMine: () => true })
    const w = mountGallery(share, mineFiles)
    await w.find('[data-testid="folder-frame-reconnect"]').trigger('click')
    expect(share.reconnectPermission).toHaveBeenCalled()
  })

  it('다른 네트워크에서 시작한 공유는 안내와 기록 지우기 버튼', async () => {
    const share = fakeShare({ state: ref('foreign') })
    const w = mountGallery(share)
    expect(w.find('[data-testid="folder-foreign"]').text()).toContain('다른 네트워크에서 시작한 공유예요')
    await w.find('[data-testid="folder-foreign-discard"]').trigger('click')
    expect(share.discardForeign).toHaveBeenCalled()
  })
})

describe('i18n folderShare 새 문구', () => {
  const locales = import.meta.glob('../i18n/locales/*.json', { eager: true })
  const keys = Object.keys(ko.folderShare)
  it('21개 로케일 모두 ko 와 같은 folderShare 키를 가진다', () => {
    const entries = Object.entries(locales)
    expect(entries.length).toBeGreaterThanOrEqual(21)
    for (const [path, mod] of entries) {
      const j = mod.default || mod
      for (const k of keys) expect(typeof j.folderShare[k], `${path} folderShare.${k}`).toBe('string')
    }
  })
})
