// 2단계: 오버레이 스택 + 뒤로 가기 = 맨 위 오버레이 하나만 닫기
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, ref, nextTick } from 'vue'
import i18n from '../i18n/index.js'
import { useOverlay } from '../composables/ui/useOverlay'
import { useOverlayStore } from '../stores/overlay'
import ConfirmSheet from '../components/mobile/ConfirmSheet.vue'
import { useLockState } from '../composables/items/useLockState.js'

const pop = () => window.dispatchEvent(new PopStateEvent('popstate'))
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

function Sheet(name, open, onClose = () => { open.value = false }, extra = {}) {
  return defineComponent({ setup() { useOverlay(name, { open, onClose, ...extra }); return () => (open.value ? h('div', { 'data-sheet': name }) : null) } })
}
const host = (...sheets) => mount(defineComponent({ render: () => sheets.map((S) => h(S)) }), { attachTo: document.body })

describe('오버레이 스택·뒤로 가기', () => {
  it('시트 2개를 겹쳐 열고 뒤로 가기 두 번 → 위에서부터 하나씩 닫히고 페이지는 그대로', async () => {
    const a = ref(false), b = ref(false)
    const w = host(Sheet('a', a), Sheet('b', b))
    const push = vi.spyOn(history, 'pushState'), back = vi.spyOn(history, 'back')
    const url = location.href
    a.value = true; await nextTick(); b.value = true; await nextTick()
    expect(push).toHaveBeenCalledTimes(2) // 오버레이마다 한 칸 (열린 그 순간, 사용자 활동이 있을 때)
    pop(); await nextTick()
    expect([a.value, b.value]).toEqual([true, false])
    expect(push).toHaveBeenCalledTimes(2) // 뒤로 가기 처리 중에는 칸을 몰래 쌓지 않는다(삼성 인터넷이 건너뛴다)
    pop(); await nextTick()
    expect([a.value, b.value]).toEqual([false, false])
    expect(push).toHaveBeenCalledTimes(2)
    expect(back).not.toHaveBeenCalled()
    expect(location.href).toBe(url)
    expect(useOverlayStore().stack).toHaveLength(0)
    w.unmount()
  })
  it('코드로 닫으면 history 항목을 치우고(back), 그때 오는 popstate 는 무시한다', async () => {
    const a = ref(false)
    const w = host(Sheet('a', a))
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    a.value = true; await nextTick()
    a.value = false; await nextTick(); await Promise.resolve()
    expect(back).toHaveBeenCalledTimes(1)
    const b = ref(false)
    w.unmount()
    // back 이 만든 popstate: 새로 열린 오버레이를 닫으면 안 된다
    const w2 = host(Sheet('b', b)); b.value = true; await nextTick()
    pop(); await nextTick()
    expect(b.value).toBe(true)
    w2.unmount()
  })
  it('닫기를 거부(false)하면 열린 채 칸을 다시 쌓는다', async () => {
    const a = ref(false)
    const w = host(Sheet('a', a, undefined, { onBack: () => false }))
    a.value = true; await nextTick()
    const push = vi.spyOn(history, 'pushState')
    pop(); await nextTick()
    expect(a.value).toBe(true)
    expect(push).toHaveBeenCalledTimes(1) // 거부할 때만 칸을 되돌려 쌓는다
    expect(useOverlayStore().stack).toHaveLength(1)
    w.unmount()
  })
  it('Esc 는 맨 위 오버레이만 닫는다', async () => {
    const a = ref(true), b = ref(true)
    const w = host(Sheet('a', a), Sheet('b', b))
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect([a.value, b.value]).toEqual([true, false])
    w.unmount()
  })
  it('modal:false(선택 모드)는 모달 수에 세지 않고 맨 아래층이다', async () => {
    const sel = ref(true), sheet = ref(true)
    const w = host(Sheet('sel', sel, undefined, { modal: false }), Sheet('sheet', sheet))
    await nextTick()
    expect(useOverlayStore().modalCount).toBe(1)
    pop(); await nextTick()
    expect([sel.value, sheet.value]).toEqual([true, false]) // 위의 시트가 먼저 닫힌다
    pop(); await nextTick()
    expect(sel.value).toBe(false)
    w.unmount()
  })
})

describe('확인창·잠금과 뒤로 가기', () => {
  it('확인창이 시트 위에 있을 때 뒤로 가기는 확인창만 닫는다', async () => {
    const sheet = ref(true), confirm = ref(true)
    const Host = defineComponent({
      setup() { useOverlay('sheet', { open: sheet, onClose: () => { sheet.value = false } }); return () => h(ConfirmSheet, { open: confirm.value, title: 'T', body: 'B', onCancel: () => { confirm.value = false } }) }
    })
    const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
    await nextTick()
    // 확인창이 나중에 열렸다고 가정: 순서를 만들기 위해 확인창을 한 번 닫았다 다시 연다
    confirm.value = false; await nextTick(); confirm.value = true; await nextTick()
    pop(); await nextTick()
    expect(confirm.value).toBe(false)
    expect(sheet.value).toBe(true)
    w.unmount()
  })
  it('잠금 해제 상태(열쇠)는 뒤로 가기로 시트가 닫혀도 유지된다', async () => {
    const L = useLockState(); L.resetLockState()
    const lock = await L.setLock('ip', 'pw1234')
    const a = ref(true)
    const w = host(Sheet('a', a)); await nextTick()
    pop(); await nextTick()
    expect(a.value).toBe(false)
    expect(L.isLocked('ip')).toBe(true)
    expect(L.keyFor(lock.salt)).toBeTruthy()
    w.unmount(); L.resetLockState()
  })
})
