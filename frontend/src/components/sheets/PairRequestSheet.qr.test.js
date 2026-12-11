import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import PairRequestSheet from './PairRequestSheet.vue'
import i18n from '../../i18n/index.js'
import { PAIR_CONTEXT_KEY } from '../../utils/pairContext'

const peer = { socketId: 'p1', identity: { adj: 1, animal: 1 }, deviceType: 'mobile', browser: 'Safari', os: 'iOS' }
let wrapper
const q = (id) => document.body.querySelector(`[data-testid="${id}"]`)
afterEach(() => { wrapper?.unmount(); i18n.global.locale.value = 'ko' })

describe('QR 연결 요청 화면', () => {
  it('PC 요청 창: 그림 대신 QR 안내, 키가 준비되면 수락 한 번이 수락+확인', async () => {
    i18n.global.locale.value = 'ko'
    const session = { sessionId: 's1', role: 'responder', state: 'incoming', sameNetwork: false, legacy: false, viaQr: true, sas: [1, 2, 3, 4], peer }
    wrapper = mount(PairRequestSheet, { props: { session }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.vm.$nextTick()
    expect(document.body.querySelector('#pair-request-title').textContent).toBe('QR로 연결 요청')
    expect(q('pair-qr-body')).not.toBeNull()
    expect(document.body.querySelectorAll('[data-testid="pair-sas"], [data-testid="pair-sas-loading"]').length).toBe(0)
    expect(q('pair-accept').disabled).toBe(false)
    q('pair-accept').click()
    expect(wrapper.emitted('respond')[0][0]).toEqual({ accept: true, same: true })
  })

  it('PC 요청 창: 키가 준비되기 전에는 수락할 수 없다', async () => {
    const session = { sessionId: 's1', role: 'responder', state: 'incoming', sameNetwork: false, legacy: false, viaQr: true, sas: null, peer }
    wrapper = mount(PairRequestSheet, { props: { session }, global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.vm.$nextTick()
    expect(q('pair-accept').disabled).toBe(true)
  })

})
