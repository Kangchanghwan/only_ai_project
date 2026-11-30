/**
 * @file identityName.js
 * @description 기기 이름표(형용사+동물) 검증·이름 만들기 (순수 함수, 브라우저 전역 없음).
 *              identity.js 가 다시 내보내고, 터미널(cli)도 이것을 쓴다.
 *              인덱스 순서는 backend/src/utils/identity.ts, i18n의 identity.adj / identity.animal 과 같아야 한다.
 */

export const ADJ_COUNT = 24
export const ANIMAL_COUNT = 24

/** 서버가 준 identity가 표시 가능한 형태인지 */
export function isValidIdentity(identity) {
  return !!identity &&
    Number.isInteger(identity.adj) && identity.adj >= 0 && identity.adj < ADJ_COUNT &&
    Number.isInteger(identity.animal) && identity.animal >= 0 && identity.animal < ANIMAL_COUNT
}

/** 두 identity가 같은 조합인지 (방 안에서 조합은 유일하므로 같은 기기로 본다) */
export function sameIdentity(a, b) {
  return isValidIdentity(a) && isValidIdentity(b) &&
    a.adj === b.adj && a.animal === b.animal && (a.suffix ?? 0) === (b.suffix ?? 0)
}

const GENDER_INDEX = { m: 0, f: 1, n: 2 }

/** "Sonolento/Sonolenta" 같은 성별 활용형 중 동물 성별에 맞는 것을 고른다 */
function pickForm(raw, genderChar) {
  const forms = raw.split('/')
  const idx = GENDER_INDEX[genderChar] ?? 0
  return forms[Math.min(idx, forms.length - 1)]
}

/**
 * 보는 사람의 언어로 이름을 만든다. 예) ko "졸린 판다", en "Sleepy Panda"
 * @param {{adj:number, animal:number, suffix?:number}} identity
 * @param {(key:string, params?:object) => string} t
 */
export function identityName(identity, t) {
  if (!isValidIdentity(identity)) return ''
  const gender = t('identity.gender')
  const genderChar = /^[mfn]{24}$/.test(gender) ? gender[identity.animal] : 'm'
  const adj = pickForm(t(`identity.adj[${identity.adj}]`), genderChar)
  const animal = t(`identity.animal[${identity.animal}]`)
  const name = t('identity.nameFormat', { adj, animal })
  return identity.suffix ? `${name} ${identity.suffix}` : name
}
