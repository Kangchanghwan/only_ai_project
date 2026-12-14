import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import OtherNetworkList from './OtherNetworkList.vue'
import i18n from '../../i18n/index.js'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'
import { GROUP_INVITE_CONTEXT_KEY } from '../../utils/groupInviteContext'

const now = Date.now()
const dev = (id, n, extra = {}) => ({ socketId: id, identity: { adj: n, animal: n, suffix: 0 }, browser: 'chrome', os: 'mac', deviceLabel: 'mac', deviceType: 'desktop', joinedAt: now - n * 60_000, ...extra })
const D = [dev('a', 5), dev('b', 1, { deviceType: 'mobile', deviceLabel: 'iphone' }), dev('c', 3, { deviceType: 'tablet', deviceLabel: 'ipad' })]
beforeEach(() => { i18n.global.locale.value = 'ko'; document.body.innerHTML = '' })

const mkPair = (props = {}, states = {}) => {
  const ctx = { states: ref(states), invite: vi.fn(), cancel: vi.fn(), confirm: vi.fn(), open: vi.fn() }
  const w = mount(OtherNetworkList, { props: { devices: D, mode: 'pair', ...props }, global: { plugins: [i18n], provide: { [PAIR_CONTEXT_KEY]: ctx } }, attachTo: document.body })
  return { w, ctx }
}
const mkGroup = (props = {}, states = {}) => {
  const ctx = { states: ref(states), invite: vi.fn(), cancel: vi.fn() }
  const w = mount(OtherNetworkList, { props: { devices: D, mode: 'group', roomId: 'prv-g-x', ...props }, global: { plugins: [i18n], provide: { [GROUP_INVITE_CONTEXT_KEY]: ctx } }, attachTo: document.body })
  return { w, ctx }
}

describe('OtherNetworkList 접힘·목록', () => {
  it('제목 "다른 네트워크 기기 N대"가 기본 접힘(화살표 아래), 누르면 화살표 위와 함께 펼쳐진다', async () => {
    const { w } = mkPair()
    expect(w.get('[data-testid="other-network-title"]').text()).toBe('다른 네트워크 기기 3대')
    expect(w.get('[data-testid="other-network-toggle"]').attributes('aria-expanded')).toBe('false')
    expect(w.get('[data-testid="other-network-toggle"] [data-testid="icon-chevron"]').attributes('data-dir')).toBe('down')
    expect(w.find('[data-testid="other-network-body"]').exists()).toBe(false)
    await w.get('[data-testid="other-network-toggle"]').trigger('click')
    expect(w.get('[data-testid="other-network-toggle"]').attributes('aria-expanded')).toBe('true')
    expect(w.get('[data-testid="other-network-toggle"] [data-testid="icon-chevron"]').attributes('data-dir')).toBe('up')
    expect(w.findAll('[data-testid="other-network-item"]')).toHaveLength(3)
    await w.get('[data-testid="other-network-toggle"]').trigger('click')
    expect(w.find('[data-testid="other-network-body"]').exists()).toBe(false)
  })
  it('기기가 없으면 아무것도 그리지 않고, 잘린 기기 수(more)는 제목 수와 안내에 들어간다', async () => {
    expect(mkPair({ devices: [] }).w.find('[data-testid="other-network-list"]').exists()).toBe(false)
    const { w } = mkPair({ devices: [D[0]], more: 4, open: true })
    expect(w.get('[data-testid="other-network-title"]').text()).toBe('다른 네트워크 기기 5대')
    expect(w.get('[data-testid="other-network-more"]').text()).toContain('4대')
  })
  it('최근 접속 순으로 정렬, 항목은 이름 + 종류 + 최근 접속', () => {
    const { w } = mkPair({ open: true })
    const metas = w.findAll('[data-testid="other-network-meta"]').map((m) => m.text())
    expect(metas[0]).toMatch(/ · 1분 전 접속$/) // joinedAt 가장 최근(1분 전)
    expect(metas[1]).toMatch(/ · 3분 전 접속$/)
    expect(metas[2]).toMatch(/ · 5분 전 접속$/)
    expect(metas[0]).toContain('iPhone')
    expect(metas[0]).toContain('접속')
    expect(w.findAll('[data-testid="other-network-name"]')).toHaveLength(3)
  })
  it('기기·브라우저가 없으면 종류로 대체, 접속 시각이 없으면 생략한다', () => {
    const { w } = mkPair({ devices: [dev('z', 2, { browser: undefined, joinedAt: undefined })], open: true })
    expect(w.get('[data-testid="other-network-meta"]').text()).toBe('PC')
  })
})

describe('OtherNetworkList 버튼 모드', () => {
  it('pair: "연결 요청"(코랄 테두리) → pair.invite(기기), 안내 문구', async () => {
    const { w, ctx } = mkPair({ open: true })
    const btn = w.findAll('[data-testid="other-network-request"]')[0]
    expect(btn.text()).toBe('연결하기')
    expect(btn.classes()).toContain('border-ink')
    await btn.trigger('click')
    expect(ctx.invite).toHaveBeenCalledWith(expect.objectContaining({ socketId: 'b' }))
    expect(w.get('[data-testid="other-network-hint"]').text()).toBe('수락하면 둘만 쓰는 방이 열려요')
  })
  it('group: "이 방에 초대"(scope-private 파랑 테두리) → group.invite(기기, roomId)', async () => {
    const { w, ctx } = mkGroup({ open: true })
    const btn = w.findAll('[data-testid="other-network-request"]')[0]
    expect(btn.text()).toBe('이 방에 초대')
    expect(btn.classes()).toContain('border-scope-private')
    expect(w.get('[data-testid="other-network-list"]').attributes('data-mode')).toBe('group')
    await btn.trigger('click')
    expect(ctx.invite).toHaveBeenCalledWith(expect.objectContaining({ socketId: 'b' }), 'prv-g-x')
  })
  it('group: 방 ID나 문맥이 없으면 버튼을 그리지 않는다', () => {
    const w = mount(OtherNetworkList, { props: { devices: D, mode: 'group', open: true }, global: { plugins: [i18n] } })
    expect(w.find('[data-testid="other-network-request"]').exists()).toBe(false)
  })
})

describe('OtherNetworkList 요청 상태', () => {
  it('pair 요청 뒤: "수락 기다리는 중" + 취소(세션 취소), 다른 기기 버튼은 그대로', async () => {
    const { w, ctx } = mkPair({ open: true }, { b: { state: 'pending', sessionId: 's1' } })
    expect(w.get('[data-testid="other-network-waiting"]').text()).toBe('수락 기다리는 중')
    expect(w.findAll('[data-testid="other-network-request"]')).toHaveLength(2)
    await w.get('[data-testid="other-network-cancel"]').trigger('click')
    expect(ctx.cancel).toHaveBeenCalledWith('s1')
  })
  it('group 요청 뒤도 같은 모양: "수락 기다리는 중" + 취소(inviteId 취소), 수락되면 "연결 중"', async () => {
    const { w, ctx } = mkGroup({ open: true }, { b: { state: 'pending', inviteId: 'i1' }, a: { state: 'connecting', inviteId: 'i2' } })
    expect(w.get('[data-testid="other-network-waiting"]').text()).toBe('수락 기다리는 중')
    expect(w.get('[data-testid="other-network-connecting"]').text()).toBe('연결 중')
    await w.get('[data-testid="other-network-cancel"]').trigger('click')
    expect(ctx.cancel).toHaveBeenCalledWith('i1')
  })
  it('pair: 이미 연결된 기기는 "방 열기"', async () => {
    const { w, ctx } = mkPair({ open: true }, { b: { state: 'paired', roomId: 'prv-g-1' } })
    await w.get('[data-testid="other-network-open"]').trigger('click')
    expect(ctx.open).toHaveBeenCalledWith('prv-g-1')
  })
  it('inline-confirm: 그림이 오면 목록 안에서 같아요/달라요', async () => {
    const { w, ctx } = mkPair({ open: true, inlineConfirm: true }, { b: { state: 'pending', sessionId: 's1', sas: [1, 2, 3, 4], confirmed: false } })
    expect(w.find('[data-testid="other-network-confirm"]').exists()).toBe(true)
    await w.get('[data-testid="other-network-not-same"]').trigger('click')
    expect(ctx.cancel).toHaveBeenCalledWith('s1')
    const off = mkPair({ open: true }, { b: { state: 'pending', sessionId: 's1', sas: [1, 2, 3, 4] } })
    expect(off.w.find('[data-testid="other-network-confirm"]').exists()).toBe(false)
  })
})
