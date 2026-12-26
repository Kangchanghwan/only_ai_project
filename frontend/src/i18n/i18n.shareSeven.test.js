import { describe, it, expect } from 'vitest'

const files = import.meta.glob('./locales/*.json', { eager: true })
const KEYS = ['text.openLink', 'file.received', 'file.receivedByCount', 'file.receivedDevices', 'file.receivedMore', 'notification.sharePreparing', 'notification.shareReady', 'notification.shareFailed', 'photoSave.saving', 'photoSave.done', 'photoSave.started', 'photoSave.ready', 'photoSave.save', 'photoSave.failed']
const WITH_COUNT = ['file.receivedByCount', 'file.receivedDevices', 'file.receivedMore', 'photoSave.saving', 'photoSave.done', 'photoSave.started', 'photoSave.ready', 'photoSave.failed']
const at = (o, k) => k.split('.').reduce((v, p) => v?.[p], o)

describe('열기·받음·공유·사진 저장 문구 (24개 언어)', () => {
  it.each(Object.entries(files))('%s', (_path, mod) => {
    const j = mod.default || mod
    for (const k of KEYS) expect(at(j, k), k).toBeTruthy()
    for (const k of WITH_COUNT) expect(at(j, k), k).toContain('{count}')
    // 360px 폰의 파일 줄에 들어가야 한다
    expect(j.file.receivedByCount.replace('{count}', '9').length).toBeLessThanOrEqual(20)
  })
})
