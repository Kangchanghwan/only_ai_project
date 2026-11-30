import { describe, it, expect, vi } from 'vitest'
import { PICTURE_IDS, PICTURE_COUNT, CODE_LENGTH, randomCode, routeOf, codeBytes, codeToDigits, digitsToCode, isValidCode, pictureOf, pictureKey, allPictures } from './pictureCode.js'
import manifest from '../assets/sas/manifest.json'

describe('pictureCode', () => {
  it('그림 24개, 이름 중복 없음, 모두 기존 sas 자산(manifest)에 있다', () => {
    expect(PICTURE_COUNT).toBe(24)
    expect(new Set(PICTURE_IDS).size).toBe(24)
    const ids = new Set(manifest.map((m) => m.id))
    for (const id of PICTURE_IDS) expect(ids.has(id), id).toBe(true)
  })

  it('모든 그림에 이미지 주소와 이모지가 있다', () => {
    const all = allPictures()
    expect(all).toHaveLength(24)
    for (const p of all) {
      expect(p.src, p.id).toBeTruthy()
      expect(p.emoji.length, p.id).toBeGreaterThan(0)
    }
    expect(pictureOf(24)).toBeNull()
    expect(pictureKey(0)).toBe('code.pic.banana')
  })

  it('randomCode는 0..23 정수 4개이고 중복도 나올 수 있다', () => {
    let dup = false
    const seen = new Set()
    for (let i = 0; i < 500; i++) {
      const c = randomCode()
      expect(c).toHaveLength(CODE_LENGTH)
      expect(isValidCode(c)).toBe(true)
      if (new Set(c).size < 4) dup = true
      seen.add(c[0])
    }
    expect(dup).toBe(true)
    expect(seen.size).toBe(24) // 첫 칸이 24개 그림을 고르게 쓴다
  })

  it('거절 샘플링: 편향되는 바이트(240 이상)는 버리고 다시 뽑는다', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues')
    const seq = [255, 240, 47, 5, 0, 23, 100]
    let n = 0
    spy.mockImplementation((buf) => { buf[0] = seq[n++ % seq.length]; return buf })
    const c = randomCode()
    spy.mockRestore()
    expect(c).toEqual([47 % 24, 5, 0, 23])
  })

  it('routeOf는 앞 2개, codeBytes는 4바이트, 잘못된 코드는 예외', () => {
    expect(routeOf([1, 2, 3, 4])).toEqual([1, 2])
    expect(Array.from(codeBytes([1, 2, 3, 23]))).toEqual([1, 2, 3, 23])
    expect(() => routeOf([1, 2, 3])).toThrow()
    expect(() => codeBytes([1, 2, 3, 24])).toThrow()
  })

  it('isValidCode', () => {
    expect(isValidCode([0, 0, 0, 0])).toBe(true)
    expect(isValidCode([0, 0, 0])).toBe(false)
    expect(isValidCode([0, 0, 0, -1])).toBe(false)
    expect(isValidCode([0, 0, 0, 1.5])).toBe(false)
    expect(isValidCode('1234')).toBe(false)
  })
})

describe('pictureCode 숫자 표기 (리눅스 터미널용)', () => {
  it('두 자리씩 00~23, 4개를 이어 8자리, 보여 줄 때는 4자리-4자리', () => {
    expect(codeToDigits([17, 4, 23, 11])).toBe('1704-2311')
    expect(codeToDigits([0, 0, 0, 0])).toBe('0000-0000')
    expect(() => codeToDigits([1, 2, 3, 24])).toThrow()
  })
  it('왕복: 모든 경로 값이 숫자로 적었다 되돌려도 같다(24^4 전부)', () => {
    for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) for (let c = 0; c < 24; c += 5) for (let d = 0; d < 24; d += 7) {
      expect(digitsToCode(codeToDigits([a, b, c, d]))).toEqual([a, b, c, d])
    }
    for (let i = 0; i < 200; i++) { const c = randomCode(); expect(digitsToCode(codeToDigits(c))).toEqual(c) }
  })
  it('하이픈·공백은 무시하고, 8자리가 아니거나 23을 넘는 쌍은 거절한다', () => {
    expect(digitsToCode('17042311')).toEqual([17, 4, 23, 11])
    expect(digitsToCode(' 1704 2311 ')).toEqual([17, 4, 23, 11])
    expect(digitsToCode('4829-1376')).toBeNull()
    expect(digitsToCode('1704-231')).toBeNull()
    expect(digitsToCode('1704-23111')).toBeNull()
    expect(digitsToCode('17a4-2311')).toBeNull()
    expect(digitsToCode(null)).toBeNull()
  })
  it('서버로 가는 경로(routeOf)와 SPAKE2 입력(codeBytes)은 그림 코드와 같다', () => {
    const c = digitsToCode('1704-2311')
    expect(routeOf(c)).toEqual([17, 4])
    expect(Array.from(codeBytes(c))).toEqual([17, 4, 23, 11])
  })
})
