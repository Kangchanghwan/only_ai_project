/** CLI 번들 전용: codeJoin.js 가 쓰는 vue 의 ref 만 반응성 모듈에서 가져온다 (vue 전체·템플릿 컴파일러를 번들에 넣지 않는다) */
export { ref } from '@vue/reactivity'
