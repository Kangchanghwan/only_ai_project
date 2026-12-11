// 기준선(2단계에서 갱신): 뒤로 가기(popstate)는 오버레이 스택(stores/overlay.js)이 처리한다. FileEditSheet 와 선택 모드의 동작은 그대로.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref, provide, defineComponent, h } from 'vue'
import i18n from '../i18n/index.js'
import FileGallery from '../components/items/FileGallery.vue'
import FileEditSheet from '../components/sheets/FileEditSheet.vue'
import { MOBILE_SELECT_KEY } from '../utils/mobileSelectContext'

const pop = () => window.dispatchEvent(new PopStateEvent('popstate'))
if (window.happyDOM?.settings) window.happyDOM.settings.disableIframePageLoading = true // 실제 편집기 주소로 요청이 나가지 않게
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

describe('기준선: FileEditSheet 뒤로 가기', () => {
  const client = { on: () => () => {}, whenReady: () => new Promise(() => {}), open: vi.fn(), export: vi.fn(), markSaved: vi.fn(), reply: vi.fn(), setTheme: vi.fn(), destroy: vi.fn() }
  it('열릴 때 history 한 칸을 쌓고, popstate 가 오면 (변경 없을 때) close 를 낸다', async () => {
    const push = vi.spyOn(history, 'pushState')
    const w = mount(FileEditSheet, {
      props: { file: { name: 'a.docx', roomId: 'r1', size: 100 }, scope: 'ip', hooks: { maxBytes: 5e9, getBytes: vi.fn(), add: vi.fn(), replace: vi.fn() }, clientFactory: () => client },
      global: { plugins: [i18n] }, attachTo: document.body
    })
    await flushPromises()
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ __overlay: 1 }), '', expect.any(String)) // 2단계: 오버레이 스택이 쌓는 칸
    pop()
    expect(w.emitted('close')).toHaveLength(1)
    w.unmount()
  })
})

describe('기준선: FileGallery 선택 모드 뒤로 가기', () => {
  const files = [1, 2].map((n) => ({ name: `f${n}.pdf`, size: 1000, type: 'application/pdf', roomId: 'r', created: 1000 - n, url: 'http://x/' + n }))
  it('선택 모드 진입 시 history 를 쌓고, popstate 가 오면 선택 모드가 꺼진다', async () => {
    const mode = ref(false)
    const barEl = ref(null)
    const listBarEl = ref(null)
    const Host = defineComponent({
      setup() { provide(MOBILE_SELECT_KEY, { mode, barEl, listBarEl }); return () => h('div', [h('div', { ref: (e) => { barEl.value = e } }), h('div', { ref: (e) => { listBarEl.value = e } }), h(FileGallery, { files, roomId: 'r', mobile: true })]) }
    })
    const push = vi.spyOn(history, 'pushState')
    const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
    await w.vm.$nextTick()
    document.querySelector('[data-testid="file-select-toggle"]').click(); await w.vm.$nextTick()
    expect(mode.value).toBe(true)
    expect(push).toHaveBeenCalled()
    pop(); await w.vm.$nextTick()
    expect(mode.value).toBe(false)
    w.unmount()
  })
})
