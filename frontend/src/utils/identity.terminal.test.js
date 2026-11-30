import { describe, it, expect } from 'vitest'
import { deviceName, deviceAndBrowser, identityName, isValidIdentity } from './identity.js'
import * as pure from './identityName.js'

const t = (key) => ({ 'identity.device.linux': 'Linux', 'identity.device.android_phone': 'Android', 'identity.device.mac': 'Mac' }[key] ?? key)

describe('터미널(clipshare) 기기 표시', () => {
  it('리눅스 기기가 모델 이름을 보내면 그 이름을 그대로 보여 준다', () => {
    expect(deviceName({ deviceLabel: 'linux', model: 'Linux 터미널' }, t)).toBe('Linux 터미널')
    expect(deviceName({ deviceLabel: 'linux', model: 'Linux terminal' }, t)).toBe('Linux terminal')
  })
  it('모델이 없는 일반 리눅스 브라우저와 다른 기기는 예전과 같다', () => {
    expect(deviceName({ deviceLabel: 'linux' }, t)).toBe('Linux')
    expect(deviceName({ deviceLabel: 'mac', model: 'x' }, t)).toBe('Mac')
    expect(deviceName({ deviceLabel: 'android_phone', model: 'Pixel 8' }, t)).toBe('Pixel 8')
  })
})

describe('터미널 기기+브라우저 표기', () => {
  it('터미널은 브라우저 이름을 붙이지 않는다', () => {
    const tb = (k) => ({ 'identity.browser.Unknown': '브라우저', 'identity.browser.Chrome': '크롬', 'identity.device.linux': 'Linux' }[k] ?? k)
    expect(deviceAndBrowser({ deviceLabel: 'linux', model: 'Linux 터미널', browser: 'Unknown' }, tb)).toBe('Linux 터미널')
    expect(deviceAndBrowser({ deviceLabel: 'linux', browser: 'Chrome' }, tb)).toBe('Linux 크롬')
  })
})

describe('identityName 분리 (identity.js 가 그대로 다시 내보낸다)', () => {
  it('같은 함수다', () => {
    expect(identityName).toBe(pure.identityName)
    expect(isValidIdentity).toBe(pure.isValidIdentity)
  })
})
