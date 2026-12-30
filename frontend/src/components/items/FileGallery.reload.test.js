// 목록을 다시 읽을 때 카드를 새로 만들지 않아 잠긴 파일 정보를 되묻지 않는다 (2026-12-29 요청 거절 2.6만 건의 원인)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
vi.mock('vue-i18n', async (o) => ({ ...(await o()), useI18n: () => ({ t: (k) => k, locale: { value: 'ko' } }) }))
import FileGallery from './FileGallery.vue'
import LockedFileCard from './LockedFileCard.vue'
import FileCard from './FileCard.vue'
import { useLockState } from '../../composables/items/useLockState'
import { usePrivateRooms } from '../../composables/room/usePrivateRooms'
import { r2Service } from '../../services/r2Service.js'

const ROOM = 'r'
const file = (i, extra = {}) => ({ name: 'f' + i, locked: true, size: 1, created: new Date(1e12 + i).toISOString(), roomId: ROOM, ...extra })
const list = (n, extra) => Array.from({ length: n }, (_, i) => file(i, extra))
const global = { stubs: { teleport: true, transition: false }, mocks: { $t: (k) => k } }
let w
const open = async (props) => { w = mount(FileGallery, { props: { files: [], texts: [], isLoading: false, roomId: 'x', scope: 'ip', mobile: true, ...props }, global }); await vi.dynamicImportSettled(); await flushPromises(); return w }
const reload = async (files) => { await w.setProps({ isLoading: true }); await flushPromises(); await w.setProps({ isLoading: false, files }); await flushPromises() }
const settle = async () => { for (let i = 0; i < 60; i++) await flushPromises() }

describe('목록 다시 읽기', () => {
  let ls
  beforeEach(() => {
    ls = useLockState(); ls.resetLockState()
    usePrivateRooms().rooms.splice(0)
    r2Service.lockedMeta = vi.fn(async () => ({ v: 1, salt: 'S', size: 1, remaining: 5 }))
    r2Service.lockedUnlock = vi.fn(async () => { throw new Error('network') })
  })
  afterEach(() => w?.unmount())

  it('비밀번호 파일 100개: 5번 다시 읽어도 파일마다 한 번만 묻는다', async () => {
    ls.rememberKey('S', {}, 'v')
    await open({ files: list(100) }); await settle()
    for (let i = 0; i < 5; i++) await reload(list(100))
    await settle()
    expect(r2Service.lockedMeta).toHaveBeenCalledTimes(100)
    expect(w.findAllComponents(LockedFileCard).every((c) => c.vm.$.setupState.hasKey)).toBe(true)
  })

  it('그룹·1:1 방에서 이름을 아는 파일은 한 번도 묻지 않고 바로 받을 수 있다', async () => {
    ls.rememberKey('S', {}, 'v')
    usePrivateRooms().rooms.push({ roomId: ROOM, status: 'online', lock: { salt: 'S' } })
    list(100).forEach((f) => ls.rememberName(ROOM, f.name, 'x.txt'))
    await open({ files: list(100) }); for (let i = 0; i < 5; i++) await reload(list(100))
    await settle()
    expect(r2Service.lockedMeta).not.toHaveBeenCalled()
    expect(w.findAllComponents(LockedFileCard).every((c) => c.vm.$.setupState.hasKey)).toBe(true)
  })

  it('이름 풀기가 실패한 카드는 목록을 다시 읽을 때 다시 해 본다', async () => {
    ls.rememberKey('S', {}, 'v')
    usePrivateRooms().rooms.push({ roomId: ROOM, status: 'online', lock: { salt: 'S' } })
    await open({ files: list(1) }); await settle()
    expect(r2Service.lockedUnlock).toHaveBeenCalledTimes(1)
    await reload(list(1)); await settle()
    expect(r2Service.lockedUnlock).toHaveBeenCalledTimes(2)
  })

  it('다시 읽는 동안 카드 요소가 그대로이고, 빠진 파일은 사라지고 새 파일은 나타난다', async () => {
    await open({ files: list(3) })
    const el = w.findAllComponents(LockedFileCard)[0].element
    await w.setProps({ isLoading: true })
    expect(w.find('[data-testid="list-loading"]').exists()).toBe(false)
    expect(w.findAllComponents(LockedFileCard)[0].element).toBe(el)
    await w.setProps({ isLoading: false, files: [file(0), file(9)] }); await flushPromises()
    expect(w.findAllComponents(LockedFileCard).map((c) => c.props('file').name)).toEqual(['f0', 'f9'])
    expect(w.findAllComponents(LockedFileCard)[0].element).toBe(el)
  })

  it('처음 받는 동안과 아직 안 본 방으로 옮길 때는 전처럼 자리 표시를 보인다', async () => {
    await open({ isLoading: true })
    const ph = () => w.find('[data-testid="list-loading"]').exists()
    expect(ph()).toBe(true)
    await w.setProps({ files: list(2) }); expect(ph()).toBe(true) // 텍스트를 기다리는 중
    await w.setProps({ isLoading: false }); expect(ph()).toBe(false)
    await w.setProps({ scope: 'global', files: list(1, { roomId: 'g' }), isLoading: true }); expect(ph()).toBe(true)
    await w.setProps({ isLoading: false }); expect(ph()).toBe(false)
    await w.setProps({ files: [], isLoading: true }); expect(ph()).toBe(true) // 다시 연결하며 비운 경우
  })

  it('썸네일이 실패한 사진은 목록을 다시 읽을 때 다시 불러 본다', async () => {
    const img = (i) => ({ name: `p${i}.jpg`, url: `https://x/p${i}.jpg`, size: 10, created: new Date(1e12).toISOString(), roomId: ROOM })
    await open({ files: [img(1)] })
    const card = () => w.findComponent(FileCard).vm.$.setupState
    card().thumbFailed = true; card().imageBroken = true
    await reload([img(1)])
    expect(card().thumbFailed).toBe(false)
    expect(card().imageBroken).toBe(false)
  })
})
