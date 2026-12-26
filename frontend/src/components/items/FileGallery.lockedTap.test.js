import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref, provide, defineComponent, h } from 'vue'
import i18n from '../../i18n/index.js'
import FileGallery from './FileGallery.vue'
import { MOBILE_SELECT_KEY } from '../../utils/mobileSelectContext'
import { scopeForPrivateRoom } from '../../composables/room/useShareScope'

const ROOM = 'prv-g-' + 'a'.repeat(24)
const mk = async (scope) => {
  const mode = ref(false)
  const files = [1, 2, 3].map((n) => ({ name: 'f' + n, size: 9, roomId: ROOM, created: 1000 - n, url: 'http://x/' + n, locked: true }))
  const Host = defineComponent({
    setup() { provide(MOBILE_SELECT_KEY, { mode, barEl: ref(null), listBarEl: ref(null) }); return () => h(FileGallery, { files, texts: [], mobile: true, scope }) }
  })
  const w = mount(Host, { global: { plugins: [i18n] }, attachTo: document.body })
  await vi.waitFor(() => expect(w.findAll('.file-row')).toHaveLength(3)) // 목록은 다음 틱에 그려진다
  return { mode, w }
}
afterEach(() => { localStorage.clear(); document.body.innerHTML = '' })

describe('휴대폰에서 잠긴 파일 줄 누르기', () => {
  it('방: 짧게 누르면 선택이 시작되고 그 파일이 선택된다. 다시 누르면 풀린다', async () => {
    const { w, mode } = await mk(scopeForPrivateRoom(ROOM))
    const checked = () => w.findAll('[aria-checked="true"]').length
    await w.findAll('.file-row')[0].trigger('click')
    expect([mode.value, checked()]).toEqual([true, 1])
    await w.findAll('.file-row')[1].trigger('click')
    expect(checked()).toBe(2)
    await w.findAll('.file-row')[0].trigger('click')
    await w.findAll('.file-row')[1].trigger('click')
    expect([mode.value, checked()]).toEqual([false, 0])
    w.unmount()
  })
  it('방: 줄 안의 ⋯ 버튼은 선택을 시작하지 않는다', async () => {
    const { w, mode } = await mk(scopeForPrivateRoom(ROOM))
    await w.find('[data-testid="locked-more"]').trigger('click')
    expect(mode.value).toBe(false)
    w.unmount()
  })
  it('같은 네트워크: 비밀번호로 잠긴 파일은 지금처럼 고를 수 없다', async () => {
    const { w, mode } = await mk('ip')
    await w.findAll('.file-row')[0].trigger('click')
    expect(mode.value).toBe(false)
    w.unmount()
  })
})
