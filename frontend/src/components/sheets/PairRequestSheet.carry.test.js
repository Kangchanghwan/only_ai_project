import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PairRequestSheet from './PairRequestSheet.vue'
import i18n from '../../i18n/index.js'

const session = { sessionId: 's1', role: 'responder', state: 'incoming', viaQr: true, sameNetwork: false, sas: [1, 2, 3, 4], peer: { socketId: 'p1', identity: { adj: 1, animal: 1 } } }
const carry = [
  { key: 't1', name: '회의 메모', old: false },
  { key: 't2', name: '링크', old: false },
  { key: 't0', name: '예전 글', old: true }
]
let w
const open = (props) => { w = mount(PairRequestSheet, { props: { session, ...props }, global: { plugins: [i18n] }, attachTo: document.body }); return w }
const q = (id) => document.body.querySelector(`[data-testid="${id}"]`)
const boxes = () => [...document.body.querySelectorAll('[data-testid="carry-list"] input')]
const accept = async () => { q('pair-accept').click(); await w.vm.$nextTick(); return w.emitted('respond').at(-1)[0] }
afterEach(() => w?.unmount())

describe('수락 창: 함께 보낼 글 고르기', () => {
  it('지금 보낸 것만 미리 고르고, 예전 글은 따로 묶어 꺼 둔다', async () => {
    open({ carry })
    expect(boxes().map((b) => b.checked)).toEqual([true, true, false])
    expect(q('carry-old-title')).not.toBeNull()
    expect(q('pair-accept').textContent).toContain('2')
    expect(await accept()).toEqual({ accept: true, same: true, carry: ['t1', 't2'] })
  })
  it('하나를 빼면 버튼의 수가 바뀌고, 모두 빼면 그냥 수락이다', async () => {
    open({ carry })
    boxes()[1].click()
    await w.vm.$nextTick()
    expect(q('pair-accept').textContent).toContain('1')
    q('carry-all').click(); await w.vm.$nextTick()
    expect(boxes().every((b) => b.checked)).toBe(true)
    q('carry-all').click(); await w.vm.$nextTick()
    expect(q('pair-accept').textContent.trim()).toBe(i18n.global.t('pair.request.accept'))
    expect((await accept()).carry).toEqual([])
  })
  it('보낼 글이 없으면 목록 없이 예전 창 그대로다', async () => {
    open()
    expect(q('carry-picker')).toBeNull()
    expect(await accept()).toEqual({ accept: true, same: true })
  })
})
