import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ShareScopeTabs from './ShareScopeTabs.vue'
import PrivateRoomStrip from './PrivateRoomStrip.vue'
import i18n from '../../i18n/index.js'
import { useLockState } from '../../composables/items/useLockState'

const opts = { global: { plugins: [i18n] }, attachTo: document.body }
const G = 'prv-g-' + 'ab12'.repeat(6)
const grp = (id = G, name = '우리 방') => ({ roomId: id, name, status: 'online', peer: null })
const one = (id = 'prv-a', animal = 1) => ({ roomId: id, status: 'online', peer: { socketId: id, identity: { adj: 1, animal } } })
const tabs = (w) => w.findAll('[role="tab"]')

describe('ShareScopeTabs (늘 보이는 방 탭 바)', () => {
  it('클릭 없이 tablist에 같은 네트워크/전체 공유 탭이 바로 보인다', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip' } })
    expect(w.find('[role="tablist"]').exists()).toBe(true)
    expect(tabs(w).map((x) => x.text())).toEqual(['같은 네트워크', '전체 공유'])
    expect(w.find('[data-testid="scope-trigger"]').exists()).toBe(false)
  })

  it('모든 1:1·그룹 방이 클릭 없이 각각 탭으로 보인다 (순서: ip, global, 방들)', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one(), grp()] } })
    const t = tabs(w)
    expect(t).toHaveLength(4)
    expect(t[2].find('[data-testid="animal-avatar"]').exists()).toBe(true)
    expect(t[3].text()).toBe('우리 방')
    expect(t[3].find('[data-testid="group-tab-avatars"]').exists()).toBe(true)
  })

  it('활성 탭만 aria-selected + 굵은 ink 글씨와 ink 밑줄', () => {
    for (const [scope, idx] of [['ip', 0], ['global', 1], ['prv:prv-a', 2]]) {
      const w = mount(ShareScopeTabs, { ...opts, props: { scope, privateRooms: [one()] } })
      tabs(w).forEach((tab, i) => {
        expect(tab.attributes('aria-selected')).toBe(String(i === idx))
        expect(tab.classes().includes('border-ink')).toBe(i === idx)
        expect(tab.classes().includes('font-extrabold')).toBe(i === idx)
      })
    }
  })

  it('탭을 누르면 select를 올린다 (ip/global/prv:)', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one('prv-b', 2), grp()] } })
    await tabs(w)[1].trigger('click')
    await tabs(w)[2].trigger('click')
    await tabs(w)[3].trigger('click')
    await tabs(w)[0].trigger('click')
    expect(w.emitted('select')).toEqual([['global'], ['prv:prv-b'], ['prv:' + G], ['ip']])
  })

  it('"＋ 방"은 groupCreate일 때만, 탭이 아닌 버튼이고 누르면 group-create', async () => {
    expect(mount(ShareScopeTabs, { ...opts, props: { scope: 'ip' } }).find('[data-testid="group-create"]').exists()).toBe(false)
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: true } })
    const btn = w.find('[data-testid="group-create"]')
    expect(btn.attributes('aria-label')).toBe('그룹 방 만들기')
    expect(btn.attributes('role')).toBeUndefined()
    expect(tabs(w)).toHaveLength(2)
    await btn.trigger('click')
    expect(w.emitted('group-create')).toHaveLength(1)
  })

  it('범위 색 표시: 전체 공유·방 탭에만 8px 네모, 같은 네트워크에는 없다', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one()] } })
    const t = tabs(w)
    expect(t[0].find('span.w-2.h-2').exists()).toBe(false)
    expect(t[0].find('[data-testid="scope-icon-ip"]').exists()).toBe(true) // 같은 네트워크: 와이파이 아이콘
    expect(t[1].find('[data-testid="scope-icon-global"]').exists()).toBe(true) // 전체 공유: 지구본 아이콘
    expect(t[0].find('[data-testid="scope-avatars-ip"]').exists()).toBe(false)
    expect(t[2].find('[data-testid="scope-mark-private"]').classes()).toContain('bg-scope-private')
  })

  it('highlightRoomId인 방 탭에만 활동 점이 붙는다', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one('prv-a'), one('prv-b', 2)], highlightRoomId: 'prv-b' } })
    const t = tabs(w)
    expect(t[2].find('[data-testid="tab-highlight"]').exists()).toBe(false)
    expect(t[3].find('[data-testid="tab-highlight"]').exists()).toBe(true)
  })

  it('이름 없는 그룹 방은 "이름 없는 방", 긴 이름은 truncate + 최대 폭 제한', () => {
    const LONG = '수줍은 부엉이의 아주아주 긴 방 이름입니다'
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [grp(G, ''), grp('prv-g-' + 'cd34'.repeat(6), LONG)] } })
    const names = w.findAll('[data-testid="group-tab-name"]')
    expect(names[0].text()).toBe('이름 없는 방')
    expect(names[1].classes()).toContain('truncate')
    expect(tabs(w)[3].classes()).toContain('max-w-[15rem]')
  })

  it('방이 많아도 모두 탭으로 그려지고 한 줄 가로 스크롤이다', () => {
    const rooms = Array.from({ length: 12 }, (_, i) => one('prv-' + i, (i % 5) + 1))
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: rooms, groupCreate: true } })
    expect(tabs(w)).toHaveLength(14)
    const list = w.find('[data-testid="room-tablist"]')
    expect(list.classes()).toContain('overflow-x-auto')
    expect(list.classes()).toContain('flex-nowrap')
    expect(tabs(w)[0].classes()).toContain('whitespace-nowrap')
  })

  it('같은 네트워크·전체 공유는 스크롤 영역 밖에 고정된다', () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one()] } })
    const area = w.get('[data-testid="room-tablist"]').element
    expect(area.contains(w.get('[data-testid="scope-option-ip"]').element)).toBe(false)
    expect(area.contains(w.get('[data-testid="scope-option-global"]').element)).toBe(false)
    expect(area.contains(w.get('[data-testid="private-tab-option"]').element)).toBe(true)
  })
  it('활성 방 탭이 가려져 있으면 방 탭 영역만 스크롤하고 페이지는 건드리지 않는다', async () => {
    const spy = vi.fn()
    Element.prototype.scrollIntoView = spy
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [one()] } })
    await w.vm.$nextTick()
    const area = w.get('[data-testid="room-tablist"]').element
    area.getBoundingClientRect = () => ({ left: 100, right: 300, top: 0, bottom: 44, width: 200, height: 44 })
    w.get('[data-testid="private-tab-option"]').element.getBoundingClientRect = () => ({ left: 350, right: 450, top: 0, bottom: 44, width: 100, height: 44 })
    area.scrollLeft = 0
    await w.setProps({ scope: 'prv:prv-a' })
    await w.vm.$nextTick()
    await w.vm.$nextTick()
    expect(area.scrollLeft).toBe(150)
    expect(spy).not.toHaveBeenCalled()
    delete Element.prototype.scrollIntoView
  })
})

describe('PrivateRoomStrip', () => {
  it('상태를 글자와 data-status로 표시한다', () => {
    const expected = { online: '접속 중', offline: '오프라인', connecting: '연결 중…', left: '나갔어요' }
    for (const [status, text] of Object.entries(expected)) {
      const w = mount(PrivateRoomStrip, { ...opts, props: { room: { ...one(), status } } })
      const el = w.find('[data-testid="private-status"]')
      expect(el.text()).toBe(text)
      expect(el.attributes('data-status')).toBe(status)
    }
  })

  it('상대 이름/상태/암호화 안내를 보여 준다', () => {
    const w = mount(PrivateRoomStrip, { ...opts, props: { room: one() } })
    expect(w.find('[data-testid="private-strip-title"]').text()).toContain('쓰는 방')
    expect(w.text()).toContain('자동으로 암호화돼요')
  })

  it('연결 끊기는 메뉴 → 확인을 거쳐야 leave를 올린다', async () => {
    const w = mount(PrivateRoomStrip, { ...opts, props: { room: one() } })
    await w.find('[data-testid="private-menu"]').trigger('click')
    await w.find('[data-testid="private-leave"]').trigger('click')
    expect(w.emitted('leave')).toBeUndefined()
    await w.find('[data-testid="private-leave-ok"]').trigger('click')
    expect(w.emitted('leave')[0]).toEqual(['prv-a'])
  })
})

describe('ShareScopeTabs 넘침 표시', () => {
  const rooms = [one('prv-a', 1), one('prv-b', 2), grp()]
  function stub(w, { sw, cw, left = 0, rights }) {
    const bar = w.find('[data-testid="room-tablist"]').element
    Object.defineProperty(bar, 'scrollWidth', { configurable: true, value: sw })
    Object.defineProperty(bar, 'clientWidth', { configurable: true, value: cw })
    bar.scrollLeft = left
    bar.getBoundingClientRect = () => ({ right: cw, left: 0 })
    w.findAll('[role="tab"]').forEach((t, i) => { t.element.getBoundingClientRect = () => ({ right: rights[i] }) })
    return bar
  }
  it('넘치면 +N 버튼과 오른쪽 페이드, 안 넘치면 없다', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: rooms, groupCreate: true } })
    expect(w.find('[data-testid="tabs-more-right"]').exists()).toBe(false)
    const bar = stub(w, { sw: 800, cw: 300, rights: [100, 200, 300, 400, 500] })
    bar.scrollIntoView = undefined
    await bar.dispatchEvent(new Event('scroll'))
    await w.vm.$nextTick()
    const btn = w.find('[data-testid="tabs-more-right"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('+2')
    expect(btn.attributes('aria-label')).toBe('방 2개 더 있어요')
    expect(w.find('[data-testid="tabs-fade-right"]').exists()).toBe(true)
    expect(w.find('[data-testid="tabs-fade-left"]').exists()).toBe(false)
    const spy = vi.fn()
    bar.scrollBy = spy
    await btn.trigger('click')
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }))
  })
  it('스크롤이 시작을 벗어나면 왼쪽 페이드', async () => {
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: rooms } })
    const bar = stub(w, { sw: 800, cw: 300, left: 200, rights: [-100, 0, 100, 200, 300] })
    await bar.dispatchEvent(new Event('scroll'))
    await w.vm.$nextTick()
    expect(w.find('[data-testid="tabs-fade-left"]').exists()).toBe(true)
  })

  describe('키보드 (WAI-ARIA 탭)', () => {
    const rooms = [one()]
    const key = async (w, i, k) => { await tabs(w)[i].trigger('keydown', { key: k }) }
    it('선택된 탭만 tabindex 0, 나머지는 -1', () => {
      const w = mountControls('global')
      expect(tabs(w).map((x) => x.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
    })
    it('→ 키로 다음 탭 선택 emit', async () => {
      const w = mountControls('ip')
      await key(w, 0, 'ArrowRight')
      expect(w.emitted('select')[0]).toEqual(['global'])
    })
    it('끝에서 → 는 처음으로, 처음에서 ← 는 끝으로 순환', async () => {
      const w = mountControls('prv:prv-a')
      await key(w, 2, 'ArrowRight')
      expect(w.emitted('select')[0]).toEqual(['ip'])
      await key(w, 0, 'ArrowLeft')
      expect(w.emitted('select')[1]).toEqual(['prv:prv-a'])
    })
    it('Home/End는 처음/마지막 탭', async () => {
      const w = mountControls('global')
      await key(w, 1, 'End')
      expect(w.emitted('select')[0]).toEqual(['prv:prv-a'])
      await key(w, 1, 'Home')
      expect(w.emitted('select')[1]).toEqual(['ip'])
    })
    function mountControls(scope) { return mount(ShareScopeTabs, { ...opts, props: { scope, privateRooms: rooms } }) }
  })
})

describe('ShareScopeTabs 잠금 표시', () => {
  it('잠긴 범위의 탭 글자 앞에만 자물쇠 아이콘이 붙는다', async () => {
    const l = useLockState()
    l.resetLockState()
    const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip' } })
    expect(w.find('[data-testid="scope-lock-ip"]').exists()).toBe(false)
    await l.setLock('global', 'abcd', { iterations: 1000 })
    await w.vm.$nextTick()
    const icon = w.find('[data-testid="scope-option-global"] [data-testid="scope-lock-global"]')
    expect(icon.exists()).toBe(true)
    expect(icon.element.nextElementSibling.textContent).toBe('잠금 켜짐')
    expect(w.find('[data-testid="scope-lock-ip"]').exists()).toBe(false)
    await l.setLock('ip', 'abcd', { iterations: 1000 })
    await w.vm.$nextTick()
    expect(w.find('[data-testid="scope-option-ip"] [data-testid="scope-lock-ip"]').exists()).toBe(true)
    l.resetLockState()
    w.unmount()
  })

  describe('방 목록 버튼과 상대 기기 아바타', () => {
    const idn = (n) => ({ adj: n, animal: n })
    it('방이 있으면 "＋ 방" 대신 "방 N ▾"가 나오고 누르면 rooms-open', async () => {
      const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', groupCreate: true, privateRooms: [grp(), one()] } })
      expect(w.find('[data-testid="group-create"]').exists()).toBe(false)
      const btn = w.find('[data-testid="room-list-open"]')
      expect(btn.text()).toContain('방 2개')
      expect(btn.attributes('role')).toBeUndefined()
      await btn.trigger('click')
      expect(w.emitted('rooms-open')).toHaveLength(1)
    })
    it('방 탭 이름 앞에 지금 접속 중인 다른 기기를 최대 3개 겹쳐 보이고(왼쪽이 위) 4개 이상이면 3개 + "+N" 원', () => {
      const five = [1, 2, 3, 4, 5].map((n) => ({ identity: idn(n) }))
      const C = 'prv-g-' + 'ef56'.repeat(6)
      const w = mount(ShareScopeTabs, { ...opts, props: { scope: 'ip', privateRooms: [grp(G, 'A'), grp('prv-g-' + 'cd34'.repeat(6), 'B'), grp(C, 'C')], roomMembers: { [G]: five, [C]: five.slice(0, 3) } } })
      const [a, b, c] = tabs(w).slice(2)
      const av = a.findAll('[data-testid="room-avatar"]')
      expect(av).toHaveLength(3)
      expect(Number(av[0].element.style.zIndex)).toBeGreaterThan(Number(av[1].element.style.zIndex))
      expect(av[1].classes()).toContain('-ml-2.5')
      expect(av[0].classes().join(' ')).toContain('ring-[1.5px]')
      expect(a.find('[data-testid="room-avatars-more"]').text()).toBe('+2')
      expect(c.findAll('[data-testid="room-avatar"]')).toHaveLength(3)
      expect(c.find('[data-testid="room-avatars-more"]').exists()).toBe(false)
      // 아무도 접속하지 않으면 회색 방 아이콘 (점선 원·흐린 아바타 없음)
      expect(b.find('[data-testid="group-tab-icon"]').exists()).toBe(true)
      expect(b.find('[data-testid="room-avatars-empty"]').classes()).toContain('text-text-secondary')
      expect(b.find('[data-testid="room-avatar"]').exists()).toBe(false)
    })
  })
})

describe('ShareScopeTabs 빈 이름 방어', () => {
  it('그룹 방 이름이 비었거나 공백·문자열이 아니어도 탭에는 기본 이름이 보인다', () => {
    const rooms = ['', '   ', null, undefined, {}].map((name, i) => ({ roomId: 'prv-g-' + String(i).repeat(24), name, status: 'online', peer: null }))
    const w = mount(ShareScopeTabs, { global: { plugins: [i18n] }, props: { scope: 'ip', privateRooms: rooms } })
    const names = w.findAll('[data-testid="group-tab-name"]').map((x) => x.text())
    expect(names).toHaveLength(5)
    expect(names.every((n) => n.startsWith('이름 없는 방'))).toBe(true)
  })
})
