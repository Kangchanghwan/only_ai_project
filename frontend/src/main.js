import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'
import App from './App.vue'
import i18n, { i18nReady } from './i18n'
import { useTheme } from './composables/ui/useTheme'
import { initActivationMetrics } from './utils/activationMetrics'
import { initInappMetric } from './utils/uploadMeta'
import { installChunkErrorRecovery } from './utils/chunkErrorRecovery'
import { fillMobileBoot, finishMobileBoot } from './utils/mobileBoot'

// 앱이 마운트되기 전에 테마 초기화
const { initTheme } = useTheme()
initTheme()
// 주소의 utm_*가 앱 시작 때 지워지기 전에 첫 주소를 읽는다 (측정 전용, 화면 변화 없음)
initActivationMetrics()
initInappMetric()
// 배포로 사라진 옛 청크를 못 받으면(옛 탭) 한 번 새로고침한다
installChunkErrorRecovery()

// 초기 로케일 메시지가 준비된 뒤 마운트해 번역 키가 잠깐 노출되지 않게 한다
i18nReady().then(() => {
  // 로드 완료 후 locale 적용은 i18n 모듈이 하지만, 마운트 전에 확실히 맞춘다
  createApp(App)
    .use(createPinia())
    .use(i18n)
    .mount('#app')
  // 폰 첫 화면(#mobile-boot): 프리렌더 중에는 그 언어 문구로 채워 정적 HTML에 남기고, 실제 사용자는 마운트 직후 걷어 낸다
  if (window.__PRERENDER__) fillMobileBoot((k, a) => i18n.global.t(k, a))
  finishMobileBoot()
})

// Service Worker 등록 (Web Share Target API 지원)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((reg) => console.log('[SW] Registered:', reg.scope))
      .catch((err) => console.warn('[SW] Registration failed:', err))
  })
}
