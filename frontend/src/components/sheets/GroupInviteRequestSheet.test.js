import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import GroupInviteRequestSheet from './GroupInviteRequestSheet.vue'
import i18n from '../../i18n/index.js'

const REQ = { inviteId: 'i1', roomId: 'prv-g-x', roomName: '우리 집', from: { socketId: 'a', identity: { adj: 1, animal: 1, suffix: 0 }, browser: 'chrome', os: 'mac', deviceLabel: 'mac' }, sameNetwork: false, state: 'asking' }
const q = (id) => document.body.querySelector(`[data-testid="${id}"]`)
const mk = (request) => mount(GroupInviteRequestSheet, { props: { request }, attachTo: document.body, global: { plugins: [i18n] } })
beforeEach(() => { i18n.global.locale.value = 'ko'; document.body.innerHTML = '' })

describe('GroupInviteRequestSheet', () => {
  it('요청이 없으면 그리지 않는다', () => {
    mk(null)
    expect(q('group-invite-request-sheet')).toBeNull()
  })
  it('방 이름·보낸 기기·수락/거절을 보인다 (PairRequestSheet와 같은 껍데기)', () => {
    mk(REQ)
    const sheet = q('group-invite-request-sheet')
    expect(sheet.className).toContain('z-[70]')
    expect(sheet.textContent).toContain("'우리 집' 방에 들어오라는 초대예요")
    expect(q('group-invite-request-name').textContent.length).toBeGreaterThan(0)
    expect(q('group-invite-request-accept').textContent).toBe('수락')
    expect(q('group-invite-request-decline').textContent).toBe('거절')
    expect(sheet.querySelector('[role="alertdialog"]').className).toContain('border-t-scope-private')
  })
  it('이름이 없으면 일반 문구', () => {
    mk({ ...REQ, roomName: '' })
    expect(q('group-invite-request-room').textContent).toBe('그룹 방에 들어오라는 초대예요')
  })
  it('수락·거절 버튼은 respond(true/false)', async () => {
    const w = mk(REQ)
    q('group-invite-request-accept').click()
    q('group-invite-request-decline').click()
    expect(w.emitted('respond')).toEqual([[true], [false]])
  })
  it('수락 뒤(waiting)에는 "받는 중" + 취소만, Esc는 거절/취소', async () => {
    const w = mk({ ...REQ, state: 'waiting' })
    expect(q('group-invite-request-getting')).not.toBeNull()
    expect(q('group-invite-request-accept')).toBeNull()
    q('group-invite-request-cancel').click()
    expect(w.emitted('cancel')).toEqual([['i1']])
    w.unmount(); document.body.innerHTML = ''
    const w2 = mk(REQ)
    document.querySelector('[role="alertdialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w2.emitted('respond')).toEqual([[false]])
  })
})
