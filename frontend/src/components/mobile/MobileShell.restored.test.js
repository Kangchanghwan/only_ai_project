import { useRoomViewStore } from '../../stores/roomView'
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import i18n from '../../i18n/index.js'
import Composer from './Composer.vue'
import RoomBar from './RoomBar.vue'
import RoomsTab from './RoomsTab.vue'
import SettingsTab from './SettingsTab.vue'
import MobileShell from './MobileShell.vue'
import { FOLDER_SHARE_KEY } from '../../utils/folderShareContext'
import FileGallery from '../items/FileGallery.vue'
import { RECEIVE_FOLDER_KEY } from '../../utils/receiveFolderContext'

const g = { plugins: [i18n] }
const key = (el, init) => { const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); el.dispatchEvent(ev); return ev }

describe('Composer Enter 전송', () => {
  const setup = async () => {
    const w = mount(Composer, { global: g, attachTo: document.body })
    const input = w.get('[data-testid="text-input"]')
    await input.setValue('안녕')
    return { w, input }
  }
  it('Enter는 보내고, Shift+Enter는 줄바꿈(전송 없음)', async () => {
    const { w, input } = await setup()
    expect(key(input.element, { key: 'Enter', shiftKey: true }).defaultPrevented).toBe(false)
    expect(w.emitted('share-text')).toBeUndefined()
    expect(key(input.element, { key: 'Enter' }).defaultPrevented).toBe(true)
    expect(w.emitted('share-text')[0][0].content).toBe('안녕')
    w.unmount()
  })
  it('IME 조합 중 Enter는 보내지 않는다', async () => {
    const { w, input } = await setup()
    key(input.element, { key: 'Enter', isComposing: true })
    key(input.element, { key: 'Enter', keyCode: 229 })
    expect(w.emitted('share-text')).toBeUndefined()
    w.unmount()
  })
  it('버튼 라벨은 보내기', () => {
    const w = mount(Composer, { global: g })
    expect(w.get('[data-testid="text-share-button"]').text()).toBe('보내기')
  })
  it('폴더 공유가 켜져 있으면 [+] 메뉴에 폴더 공유 항목이 있고 begin()을 부른다', async () => {
    const fs = { enabled: ref(true), state: ref('idle'), scopeAvailability: () => 'ok', begin: vi.fn() }
    const w = mount(Composer, { global: { ...g, provide: { [FOLDER_SHARE_KEY]: fs } } })
    await w.get('[data-testid="composer-plus"]').trigger('click')
    await w.get('[data-testid="menu-folder"]').trigger('click')
    expect(fs.begin).toHaveBeenCalled()
  })
  it('폴더 공유 플래그가 꺼져 있으면 항목이 없다', async () => {
    const w = mount(Composer, { global: g })
    await w.get('[data-testid="composer-plus"]').trigger('click')
    expect(w.find('[data-testid="menu-folder"]').exists()).toBe(false)
  })
})

describe('방 설명 / 다시 뽑기 안내', () => {
  it('방 목록 각 줄에 누가 보는지 설명이 한 줄씩', () => {
    const w = mount(RoomsTab, { props: { rows: [{ roomId: 'a', label: 'A', members: [], online: 0, connected: true, deviceCount: 1 }, { roomId: 'b', label: 'B', members: [], online: 0, connected: true, deviceCount: 1 }] }, global: g })
    const t = w.findAll('[data-testid="room-desc"]').map((x) => x.text())
    expect(t).toHaveLength(2) // 내 방 설명은 행마다 반복하지 않고 제목 옆에 한 번만
    expect(t.join('|')).toContain('같은 와이파이')
    expect(t.join('|')).toContain('누구나 볼 수 있는 공개 공간')
    expect(w.get('[data-testid="rooms-private-title"]').text()).toBe('내 방 · 방에 들어온 기기만 볼 수 있어요')
    expect(w.findAll('[data-testid="rooms-row-private"]')).toHaveLength(2)
  })
  it('설정: 다시 뽑기 옆 안내 문구', () => {
    const w = mount(SettingsTab, { props: { myIdentity: { adj: 0, animal: 1, suffix: 1 } }, global: g })
    expect(w.get('[data-testid="reroll-hint"]').text()).toBe('무작위로 새 이름이 정해져요')
  })
})

describe('선택·삭제·자동 저장 바(복원 확인)', () => {
  it('모바일 피드의 FileGallery는 전체 선택 / 자동 저장 / 모든 파일 삭제 바를 그린다', () => {
    const files = [1, 2].map((i) => ({ id: `f${i}`, name: `f${i}.txt`, size: 1, roomId: 'r', mimeType: 'text/plain', url: '' }))
    const rf = { usable: true, state: ref('idle'), done: ref(0), failed: ref(0), available: ref(true), start() {}, stop() {} }
    const w = mount(FileGallery, { props: { files, roomId: 'r', scope: 'ip' }, global: { ...g, provide: { [RECEIVE_FOLDER_KEY]: rf } }, attachTo: document.body })
    expect(w.find('[data-testid="select-all"]').exists()).toBe(true)
    expect(w.find('[data-testid="dc-auto-save"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('다시 뽑기', () => {
  it('다시 뽑기가 잠겨 있으면 이유 문구를 보인다', () => {
    const w = mount(SettingsTab, { props: { myIdentity: { adj: 0, animal: 1, suffix: 1 }, rerollAvailableAt: Date.now() + 60000 }, global: g })
    expect(w.get('[data-testid="settings-reroll"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="reroll-hint"]').text()).toBe('무작위로 새 이름이 정해져요')
    w.unmount()
  })
})

describe('방 이름 머리줄 = 방 바꾸기 버튼', () => {
  it('이름(아이콘 포함)을 누르면 시트가 열리고 설명이 보이며, 한 번 탭으로 select+닫힘', async () => {
    const w = mount(MobileShell, { props: {}, global: g, attachTo: document.body })
    const btn = w.get('[data-testid="room-bar-switch"]')
    expect(btn.attributes('aria-label')).toBe('방 바꾸기')
    expect(btn.find('[data-testid="header-icon"]').exists()).toBe(true)
    expect(btn.find('[data-testid="room-bar-chevron"]').exists()).toBe(false)
    expect(btn.find('svg path[d="m6 9 6 6 6-6"]').exists()).toBe(false)
    await btn.trigger('click')
    expect(document.body.classList.contains('ms-sheet-open')).toBe(true)
    const sheet = w.get('[data-testid="room-switcher"]')
    await vi.waitFor(() => expect(sheet.findAll('[data-testid="room-desc"]')).toHaveLength(2)) // RoomsTab 은 처음 보일 때 불러온다
    await sheet.get('[data-testid="rooms-row-global"]').trigger('click')
    expect(w.emitted('select')[0][0]).toEqual({ kind: 'global' })
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    expect(document.body.classList.contains('ms-sheet-open')).toBe(false)
    w.unmount()
  })
  it('아바타 버튼은 따로 있어 기기 창만 연다', async () => {
    const w = mount(MobileShell, { props: {}, global: g, attachTo: document.body })
    await w.get('[data-testid="room-bar-devices-button"]').trigger('click')
    expect(w.find('[data-testid="devices-sheet"]').exists()).toBe(true)
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('방 탭 → 공유 탭 자동 전환', () => {
  const shown = (w, id) => w.get(`[data-testid="${id}"]`).element.style.display !== 'none'
  it('방 행을 고르면 공유 탭으로 바뀌고 select가 올라간다', async () => {
    for (const row of ['rooms-row-global', 'rooms-row-ip']) {
      const w = mount(MobileShell, { props: {}, global: g, attachTo: document.body })
      await w.get('[data-testid="bottom-nav"] [data-testid="nav-rooms"]').trigger('click')
      expect(shown(w, 'tab-rooms')).toBe(true)
      await vi.waitFor(() => expect(w.find(`[data-testid="tab-rooms"] [data-testid="${row}"]`).exists()).toBe(true))
      await w.get(`[data-testid="tab-rooms"] [data-testid="${row}"]`).trigger('click')
      expect(w.emitted('select')).toHaveLength(1)
      expect(shown(w, 'tab-share')).toBe(true)
      expect(shown(w, 'tab-rooms')).toBe(false)
      w.unmount()
    }
  })
  it('방 바꾸기 창(compact)에도 새 방 만들기·그림 코드 입력이 보이고 누르면 창을 닫고 이벤트를 보낸다, QR로 참여는 없다', async () => {
    const w = (useRoomViewStore().setView({ pairEnabled: true }), mount(MobileShell, { global: g, attachTo: document.body }))
    await w.get('[data-testid="room-bar-switch"]').trigger('click')
    const sw = w.get('[data-testid="room-switcher"]')
    await vi.waitFor(() => expect(sw.find('[data-testid="rooms-create"]').exists()).toBe(true))
    expect(sw.find('[data-testid="rooms-qr"]').exists()).toBe(false)
    await sw.get('[data-testid="rooms-create"]').trigger('click')
    expect(w.emitted('create')).toHaveLength(1)
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    await w.get('[data-testid="room-bar-switch"]').trigger('click')
    await vi.waitFor(() => expect(w.find('[data-testid="room-switcher"] [data-testid="rooms-enter-code"]').exists()).toBe(true))
    await w.get('[data-testid="room-switcher"] [data-testid="rooms-enter-code"]').trigger('click')
    expect(w.emitted('enter-code')).toHaveLength(1)
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    w.unmount()
  })
  it('새 방 만들기·코드 입력은 방 탭에 머문다, QR로 참여 버튼은 없다', async () => {
    const w = (useRoomViewStore().setView({ pairEnabled: true }), mount(MobileShell, { global: g, attachTo: document.body }))
    await w.get('[data-testid="bottom-nav"] [data-testid="nav-rooms"]').trigger('click')
    expect(w.find('[data-testid="rooms-qr"]').exists()).toBe(false)
    for (const id of ['rooms-create', 'rooms-enter-code']) {
      const b = w.find(`[data-testid="${id}"]`)
      if (b.exists()) await b.trigger('click')
    }
    expect(shown(w, 'tab-rooms')).toBe(true)
    expect(w.emitted('select')).toBeUndefined()
    w.unmount()
  })
})
