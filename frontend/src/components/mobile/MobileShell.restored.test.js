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
import FileGallery from '../FileGallery.vue'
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

describe('머리줄 ? / 방 설명 / 다시 뽑기 안내', () => {
  it('? 버튼은 help를 올리고 방 바꾸기는 그대로', async () => {
    const w = mount(RoomBar, { props: { label: 'x' }, global: g })
    await w.get('[data-testid="room-bar-help"]').trigger('click')
    expect(w.emitted('help')).toHaveLength(1)
    expect(w.emitted('open')).toBeUndefined()
  })
  it('MobileShell: ? 를 누르면 사용법(도움말)이 열린다', async () => {
    const w = mount(MobileShell, { props: {}, global: g, attachTo: document.body })
    await w.get('[data-testid="room-bar-help"]').trigger('click')
    await w.vm.$nextTick()
    const dlg = document.querySelector('[role="dialog"]')
    expect(dlg).not.toBeNull()
    w.unmount()
  })
  it('방 목록 각 줄에 누가 보는지 설명이 한 줄씩', () => {
    const w = mount(RoomsTab, { props: { rows: [{ roomId: 'a', label: 'A', members: [], online: 0, connected: true }] }, global: g })
    const t = w.findAll('[data-testid="room-desc"]').map((x) => x.text())
    expect(t).toHaveLength(3)
    expect(t.join('|')).toContain('같은 와이파이')
    expect(t.join('|')).toContain('누구나 볼 수 있는 공개 공간')
    expect(t.join('|')).toContain('방에 들어온 기기만')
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

describe('방 바꾸기 시트·다시 뽑기', () => {
  it('시트가 열려 있는 동안 body에 ms-sheet-open(알림이 시트를 가리지 않게)이 붙고, 방을 고르면 한 번에 닫히며 select를 올린다', async () => {
    const w = mount(MobileShell, { props: {}, global: g, attachTo: document.body })
    await w.get('[data-testid="room-bar-switch"]').trigger('click')
    expect(document.body.classList.contains('ms-sheet-open')).toBe(true)
    const row = w.get('[data-testid="room-switcher"] [data-testid="rooms-row-global"]')
    await row.trigger('click')
    expect(w.emitted('select')[0][0]).toEqual({ kind: 'global' })
    expect(w.find('[data-testid="room-switcher"]').exists()).toBe(false)
    expect(document.body.classList.contains('ms-sheet-open')).toBe(false)
    w.unmount()
  })
  it('다시 뽑기가 잠겨 있으면 이유 문구를 보인다', () => {
    const w = mount(SettingsTab, { props: { myIdentity: { adj: 0, animal: 1, suffix: 1 }, rerollAvailableAt: Date.now() + 60000 }, global: g })
    expect(w.get('[data-testid="settings-reroll"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="reroll-hint"]').text()).toBe('잠시 후 다시 뽑을 수 있어요')
    w.unmount()
  })
})
