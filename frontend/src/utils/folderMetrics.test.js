import { describe, it, expect, vi } from 'vitest'
import { countBucket, bytesBucket, durationBucket, roomKindOfScope, viaOfFiles, withVia, receiveErrorCode, createSyncReporter, safeTrack } from './folderMetrics'

describe('folderMetrics 범주', () => {
  it('파일 수', () => {
    expect([0, 1, 2, 5, 6, 20, 21, 100, 101, 500, 501].map(countBucket))
      .toEqual(['0', '1', '2_5', '2_5', '6_20', '6_20', '21_100', '21_100', '101_500', '101_500', '500p'])
  })
  it('바이트', () => {
    const MB = 1024 * 1024
    expect([0, 10 * MB - 1, 10 * MB, 100 * MB, 1024 * MB - 1, 1024 * MB].map(bytesBucket))
      .toEqual(['lt10m', 'lt10m', '10_100m', '100m_1g', '100m_1g', 'gte1g'])
  })
  it('기간', () => {
    const m = 60000
    expect([0, m - 1, m, 10 * m, 60 * m, 180 * m].map(durationBucket))
      .toEqual(['lt1m', 'lt1m', '1_10m', '10_60m', '1_3h', '3hp'])
  })
  it('방 종류', () => {
    expect(roomKindOfScope('ip')).toBe('ip')
    expect(roomKindOfScope('global')).toBe('global')
    expect(roomKindOfScope('prv:x')).toBe('private')
    expect(roomKindOfScope('prv:g', () => true)).toBe('group')
    expect(roomKindOfScope(undefined)).toBe('other')
  })
  it('via: 모두 폴더면 folder, 섞이면 mixed, 없으면 붙이지 않는다', () => {
    expect(viaOfFiles([{ folder: {} }, { folder: {} }])).toBe('folder')
    expect(viaOfFiles([{ folder: {} }, {}])).toBe('mixed')
    expect(viaOfFiles([{}])).toBe(null)
    expect(viaOfFiles([])).toBe(null)
    expect(withVia({ a: 1 }, [{}])).toEqual({ a: 1 })
    expect(withVia({ a: 1 }, [{ folder: {} }])).toEqual({ a: 1, via: 'folder' })
  })
  it('받기 오류 코드는 메시지를 쓰지 않는다', () => {
    expect(receiveErrorCode(new Error('NAME_EXHAUSTED'))).toBe('name_exhausted')
    expect(receiveErrorCode(new Error('DOWNLOAD_FAILED'))).toBe('network')
    expect(receiveErrorCode(new TypeError('secret.txt'))).toBe('network')
    expect(receiveErrorCode(Object.assign(new Error('x'), { name: 'QuotaExceededError' }))).toBe('write')
    expect(receiveErrorCode(Object.assign(new Error('x'), { name: 'OperationError' }))).toBe('decrypt')
    expect(receiveErrorCode(new Error('secret.txt'))).toBe('other')
    expect(receiveErrorCode(null)).toBe('other')
  })
  it('safeTrack 은 예외를 삼킨다', () => {
    expect(() => safeTrack(() => { throw new Error('x') }, 'a', {})).not.toThrow()
  })
  it('동기화 보고기: 변경 없으면 안 보내고, 10분에 한 번, 끝낼 때 남은 것', () => {
    let t = 0
    const track = vi.fn()
    const r = createSyncReporter({ track, now: () => t })
    t = 11 * 60000; r.maybe()
    expect(track).not.toHaveBeenCalled()
    r.add(3); r.maybe()
    expect(track).toHaveBeenCalledWith('folder_share_sync', { changes_bucket: '2_5', result: 'ok' })
    r.add(1); t += 5 * 60000; r.maybe()
    expect(track).toHaveBeenCalledTimes(1)
    t += 6 * 60000; r.fail(); r.maybe()
    expect(track).toHaveBeenLastCalledWith('folder_share_sync', { changes_bucket: '1', result: 'fail' })
    r.add(7); r.flush({ transport_type: 'beacon' })
    expect(track).toHaveBeenLastCalledWith('folder_share_sync', { changes_bucket: '6_20', result: 'ok', transport_type: 'beacon' })
    r.flush(); expect(track).toHaveBeenCalledTimes(3)
  })
})
