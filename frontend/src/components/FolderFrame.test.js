import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import FileGallery from './FileGallery.vue'
import FolderFrame from './FolderFrame.vue'
import i18n from '../i18n/index.js'

const stubs = {
  FileCard: {
    name: 'FileCard',
    props: ['file', 'isSelected'],
    emits: ['toggle-selection'],
    template: '<div class="file-card-stub" :data-name="file.name" :data-selected="isSelected"></div>'
  },
  DownloadControls: true,
  TransferProgress: true,
  MultiFileQRCodeModal: true
}
const folder = (path, status = 'live') => ({ id: 'f1', path, root: path[0], status })
const file = (name, day, f) => ({
  name, roomId: 'r', url: 'https://x/' + name, size: 1,
  created: `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`, ...(f ? { folder: f } : {})
})
const mountGallery = (files) =>
  mount(FileGallery, { props: { files, roomId: 'r' }, global: { plugins: [i18n], stubs } })

describe('FileGallery 폴더 묶음', () => {
  it('폴더가 없으면 테두리 없이 기존과 같이 카드만 렌더', () => {
    const w = mountGallery([file('a', 2), file('b', 1)])
    expect(w.find('[data-testid="folder-frame"]').exists()).toBe(false)
    expect(w.findAll('.file-card-stub')).toHaveLength(2)
    expect(w.find('[data-testid="unified-list"]').findAll('section')).toHaveLength(0)
  })

  it('폴더 파일은 FileCard로 테두리 안에 렌더되고 일반 파일은 밖에 있다', () => {
    const w = mountGallery([file('in', 3, folder(['수업'])), file('out', 2)])
    const frame = w.find('[data-testid="folder-frame"]')
    expect(frame.find('.file-card-stub[data-name="in"]').exists()).toBe(true)
    expect(frame.find('.file-card-stub[data-name="out"]').exists()).toBe(false)
    expect(w.find('.file-card-stub[data-name="out"]').exists()).toBe(true)
    expect(frame.find('[data-testid="folder-frame-name"]').text()).toBe('수업')
  })

  it('제목을 누르면 테두리 안 파일 전체 선택이 토글된다', async () => {
    const w = mountGallery([file('a', 3, folder(['수업'])), file('b', 2, folder(['수업'])), file('c', 1)])
    const title = w.find('[data-testid="folder-frame-title"]')
    await title.trigger('click')
    const sel = () => w.findAll('.file-card-stub').map((c) => c.attributes('data-selected'))
    expect(sel()).toEqual(['true', 'true', 'false'])
    await title.trigger('click')
    expect(sel()).toEqual(['false', 'false', 'false'])
  })

  it('6개 이상이면 5개만 보이고 더 보기로 펼치고 접기로 되돌린다', async () => {
    const files = Array.from({ length: 7 }, (_, i) => file('f' + i, 20 - i, folder(['수업'])))
    const w = mountGallery(files)
    expect(w.findAll('.file-card-stub')).toHaveLength(5)
    const more = w.find('[data-testid="folder-frame-more"]')
    expect(more.text()).toContain('수업')
    expect(more.text()).toContain('2')
    await more.trigger('click')
    expect(w.findAll('.file-card-stub')).toHaveLength(7)
    expect(w.find('[data-testid="folder-frame-more"]').text()).toBe('접기')
    await w.find('[data-testid="folder-frame-more"]').trigger('click')
    expect(w.findAll('.file-card-stub')).toHaveLength(5)
  })

  it('하위 폴더 제목은 앞부분 보조색 + 마지막 이름 굵게', () => {
    const w = mountGallery([file('a', 3, folder(['수업', '2학년', '사진']))])
    expect(w.find('[data-testid="folder-frame-prefix"]').text()).toBe('수업 › 2학년 ›')
    expect(w.find('[data-testid="folder-frame-name"]').text()).toBe('사진')
    expect(w.find('[data-testid="folder-frame-name"]').classes()).toContain('font-bold')
  })
})

describe('FolderFrame 폭 동일성·상태', () => {
  const frame = (status) => ({
    kind: 'folder-frame', key: 'k', folderId: 'f1', path: ['A'], isRoot: true, showStatus: true,
    folder: { id: 'f1', path: ['A'], status }, items: [], total: 0
  })
  const m = (status) => mount(FolderFrame, { props: { frame: frame(status) }, global: { plugins: [i18n] } })

  it('래퍼는 카드 영역에 padding/margin/width를 주지 않고 테두리는 absolute 요소', () => {
    const w = m('live')
    const root = w.find('[data-testid="folder-frame"]').classes()
    expect(root.some((c) => /^(p[xlr]?|ml|mr|mx|w)-/.test(c))).toBe(false)
    const items = w.find('[data-testid="folder-frame-items"]').classes()
    expect(items.some((c) => /^(p[xlr]?|ml|mr|mx|w)-/.test(c))).toBe(false)
    const border = w.find('[data-testid="folder-frame-border"]').classes()
    expect(border).toContain('absolute')
    expect(border).toContain('border')
  })

  it('live는 초록 점 + 실시간, offline은 회색 점 + 오프라인', () => {
    const live = m('live').find('[data-testid="folder-frame-status"]')
    expect(live.text()).toContain('실시간')
    expect(live.find('span').classes()).toContain('bg-scope-global')
    const off = m('offline').find('[data-testid="folder-frame-status"]')
    expect(off.text()).toContain('오프라인')
    expect(off.find('span').classes()).not.toContain('bg-scope-global')
  })
})
