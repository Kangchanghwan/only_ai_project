// 실기기(삼성 인터넷) 보고: 선택 모드 → 삭제 확인창 → BACK 연속. 기대: 확인창 → 선택 모드 → 이탈.
// 원인: 뒤로 가기 처리 중에 다시 쌓은 history 칸은 사용자 활동이 없어 브라우저가 건너뛴다. 이제 칸은 오버레이가 열릴 때만 쌓는다.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, provide, defineComponent, h, nextTick } from 'vue'
import i18n from '../i18n/index.js'
import FileGallery from '../components/items/FileGallery.vue'
import ConfirmSheet from '../components/mobile/ConfirmSheet.vue'
import { MOBILE_SELECT_KEY } from '../utils/mobileSelectContext'

const files = [1, 2].map((n) => ({ name: `f${n}.pdf`, size: 1000, type: 'application/pdf', roomId: 'r', created: 1000 - n, url: 'http://x/' + n }))
const pop = () => window.dispatchEvent(new PopStateEvent('popstate'))
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

function setup() {
  const mode = ref(false), barEl = ref(null), listBarEl = ref(null), confirm = ref(false)
  const Host = defineComponent({
    setup() {
      provide(MOBILE_SELECT_KEY, { mode, barEl, listBarEl })
      return () => h('div', [
        h('div', { ref: (e) => { barEl.value = e } }),
        h('div', { ref: (e) => { listBarEl.value = e } }),
        h(FileGallery, { files, roomId: 'r', mobile: true, onDeleteSelected: () => { confirm.value = true } }),
        h(ConfirmSheet, { open: confirm.value, title: '삭제', body: '지울까요?', okLabel: '삭제', cancelLabel: '취소', onCancel: () => { confirm.value = false } })
      ])
    }
  })
  const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
  return { w, mode, confirm }
}

describe('선택 모드 뒤로 가기 연속', () => {
  it('삭제 확인창 → BACK(확인창만) → BACK(선택 모드 해제) → 그 뒤에야 이탈', async () => {
    const { w, mode, confirm } = setup()
    await nextTick()
    const push = vi.spyOn(history, 'pushState')
    document.querySelector('[data-testid="file-select-toggle"]').click(); await nextTick()
    await w.findAll('.file-row')[0].trigger('click')
    expect(mode.value).toBe(true)
    document.querySelector('[data-testid="sel-delete"]').click()
    await nextTick()
    expect(confirm.value).toBe(true)
    expect(push).toHaveBeenCalledTimes(2) // 선택 모드 + 확인창, 각각 열린 순간에
    pop(); await nextTick(); await nextTick()
    expect(confirm.value).toBe(false)
    expect(mode.value).toBe(true)
    expect(push).toHaveBeenCalledTimes(2) // 뒤로 가기 처리 중에는 새 칸을 쌓지 않는다
    pop(); await nextTick(); await nextTick()
    expect(mode.value).toBe(false)
    w.unmount()
  })
  it('⋯ 시트 → BACK(시트만, 선택 모드는 켜지지 않고 페이지도 그대로)', async () => {
    const { w, mode } = setup()
    await nextTick()
    const push = vi.spyOn(history, 'pushState')
    document.querySelector('[data-testid="file-more"]').click(); await nextTick()
    expect(document.querySelector('[data-testid="file-more-sheet"]')).not.toBeNull()
    expect(push).toHaveBeenCalledTimes(1)
    pop(); await nextTick(); await nextTick()
    expect(document.querySelector('[data-testid="file-more-sheet"]')).toBeNull()
    expect(mode.value).toBe(false)
    expect(push).toHaveBeenCalledTimes(1)
    w.unmount()
  })
})
