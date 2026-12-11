import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import TextShareBox from './items/TextShareBox.vue'
import FileGallery from './items/FileGallery.vue'
import i18n from '../i18n/index.js'
import { FOLDER_SHARE_KEY } from '../utils/folderShareContext'
import ko from '../i18n/locales/ko.json'

const stubs = { FileCard: true, LockedFileCard: true, DownloadControls: true, TransferProgress: true, LockChip: true, PasteSection: true, LockBar: true }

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
  isMine: () => false,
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
    expect(item.text()).toBe('폴더 공유')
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

describe('보내기 상자 폴더 오류 줄', () => {
  it('TOO_MANY 는 1000개 안내, EMPTY 는 공유할 파일 없음 안내', () => {
    const w1 = mountBox(fakeShare({ error: ref('TOO_MANY') }))
    expect(w1.find('[data-testid="folder-error"]').text()).toBe('파일이 1000개를 넘어 공유를 시작할 수 없어요. 폴더를 나눠 주세요.')
    const w2 = mountBox(fakeShare({ error: ref('EMPTY') }))
    expect(w2.find('[data-testid="folder-error"]').text()).toBe('공유할 파일이 없어요.')
    expect(mountBox(fakeShare()).find('[data-testid="folder-error"]').exists()).toBe(false)
  })
})

describe('FileGallery 내 폴더 테두리', () => {
  it('파일 목록 위 받기 폴더 줄이 없다', () => {
    const w = mount(FileGallery, { props: { files: [{ name: 'a', roomId: 'r', url: 'u', size: 1, created: '2026-01-02T00:00:00.000Z' }], roomId: 'r' }, global: { plugins: [i18n], stubs } })
    expect(w.find('[data-testid="receive-folder-row"]').exists()).toBe(false)
  })

  const pending = { name: 'docs', count: 12, bytes: 3 * 1024 * 1024, excluded: 3, excludedNames: ['.env', 'a.tmp'], overLimit: false, empty: false, quotaExceeded: false, quotaLeft: null,
    recent: [{ relPath: 'a.txt', name: 'a.txt', size: 10 }, { relPath: 'b.txt', name: 'b.txt', size: 20 }] }
  const mountGallery = (share, files = []) =>
    mount(FileGallery, { props: { files, roomId: 'r' }, global: { plugins: [i18n], stubs, provide: { [FOLDER_SHARE_KEY]: share } } })

  it('공유 전 확인 묶음이 없다 (pending 이어도 화면에 나오지 않는다)', () => {
    const share = fakeShare({ state: ref('pending'), pending: ref(pending) })
    const w = mountGallery(share)
    expect(w.find('[data-testid="folder-pending"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-pending-start"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-pending-cancel"]').exists()).toBe(false)
  })

  const mineFiles = [{ name: 's1', roomId: 'r', url: 'u', size: 1, created: '2026-01-02T00:00:00.000Z', folder: { id: 'F1', path: ['docs'], root: 'docs', status: 'live' } }]

  it('내 폴더 테두리에는 ⋯ 메뉴·탭 경고 줄이 없다', () => {
    const share = fakeShare({ state: ref('live'), isMine: (id) => id === 'F1', count: ref(1) })
    const w = mountGallery(share, mineFiles)
    expect(w.find('[data-testid="folder-frame-more-menu"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-frame-tabwarn"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-menu-pause"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-menu-stop"]').exists()).toBe(false)
  })

  it('다른 사람의 폴더에는 ⋯ 메뉴와 경고 줄이 없다', () => {
    const w = mountGallery(fakeShare({ state: ref('live') }), mineFiles)
    expect(w.find('[data-testid="folder-frame-more-menu"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-frame-tabwarn"]').exists()).toBe(false)
  })

  it('다시 연결 버튼과 다른 네트워크 안내가 없다', () => {
    const w = mountGallery(fakeShare({ state: ref('live'), isMine: () => true }), mineFiles)
    expect(w.find('[data-testid="folder-frame-reconnect"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-foreign"]').exists()).toBe(false)
    expect(w.find('[data-testid="folder-foreign-discard"]').exists()).toBe(false)
  })

  it('공유 중(live)에도 ▾ 메뉴의 폴더 공유는 활성이고, 고르는 중·확인 중만 비활성', async () => {
    for (const [st, disabled] of [['live', false], ['scanning', true], ['pending', true]]) {
      const w = mountBox(fakeShare({ state: ref(st) }))
      await w.find('[data-testid="folder-menu-toggle"]').trigger('click')
      const attr = w.find('[data-testid="folder-menu-folder"]').attributes('disabled')
      expect(attr !== undefined, st).toBe(disabled)
    }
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
