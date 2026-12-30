/** 전체 프로그램보다 먼저 받아 연결부터 시작하는 작은 시작 파일 (vite.config.js 의 earlyConnect 가 index.html 에 넣는다) */
import { shouldConnectEarly, startEarlySocket } from './services/earlySocket.js'

try {
  if (shouldConnectEarly()) startEarlySocket()
} catch (error) {
  // 실패해도 앱이 뜬 뒤 평소처럼 연결한다
  console.warn('[early] 미리 연결하지 못함:', error)
}
