import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RoomScreen from './RoomScreenView.vue'
import { mountRoomView } from '../../test/mountRoomView'
import i18n from '../../i18n/index.js'

const stubs = {
  AppFooter: true, LandingContent: { template: '<div data-testid="landing-content">PC와 스마트폰 사이</div>' },
  TransferProgress: true, FileGallery: true, ConnectionCard: true, TextShareBox: true, ShareScopeTabs: true
}
const base = { files: [], texts: [], scope: 'ip', mySocketId: 'me', myIdentity: { adj: 0, animal: 0 }, ipRoomDevices: [], globalRoomDevices: [] }
const mountWith = (props) => mountRoomView(RoomScreen, { props: { ...base, ...props }, global: { plugins: [i18n], stubs }, attachTo: document.body })
const insideHelp = (el) => !!el.closest('[role="dialog"], .help-modal, [data-testid="help-modal"]')

describe('RoomScreen 소개 본문 위치', () => {
  it('빈 목록이어도 홈에는 보이지 않고 도움말 창 안에 1개만 있다', async () => {
    const w = mountWith({})
    await nextTick(); await nextTick()
    const all = document.querySelectorAll('[data-testid="landing-content"]')
    expect(all).toHaveLength(1)
    expect(all[0].closest('[data-testid="empty-extra-target"]')).toBeNull()
    expect(insideHelp(all[0])).toBe(true)
    w.unmount()
  })
  it('항목이 있어도 전환해도 1개, 늘 도움말 창 안', async () => {
    const w = mountWith({ files: [{ id: 'a' }] })
    await nextTick(); await nextTick()
    expect(document.querySelectorAll('[data-testid="landing-content"]')).toHaveLength(1)
    await w.setProps({ files: [] })
    await nextTick()
    const all = document.querySelectorAll('[data-testid="landing-content"]')
    expect(all).toHaveLength(1)
    expect(insideHelp(all[0])).toBe(true)
    w.unmount()
  })
})
