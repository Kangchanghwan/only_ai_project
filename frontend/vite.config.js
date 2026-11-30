import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const isProd = mode === 'production'
  const isBuild = command === 'build'

  return {
    plugins: [vue()],
    server: {
      port: Number(process.env.PORT) || 5173,
    },
    test: {
      globals: true,
      // 터미널 클라이언트(cli) 시험도 같이 돌린다. cli 시험은 각 파일 머리의 @vitest-environment node 로 Node 환경에서 실행된다
      include: ['src/**/*.{test,spec}.?(c|m)[jt]s?(x)', '../cli/test/**/*.test.js'],
      environment: 'happy-dom',
      setupFiles: ['./src/test/setup.js'],
    },
    build: {
      // 프로덕션 빌드 최적화 - terser로 console 완전 제거
      minify: isBuild ? 'terser' : false,
      terserOptions: isBuild ? {
        compress: {
          drop_console: true,
          drop_debugger: true,
          pure_funcs: ['console.log', 'console.info', 'console.debug', 'console.warn']
        },
        format: {
          comments: false,
        },
      } : {},
      sourcemap: false,
      cssCodeSplit: true, // CSS 코드 스플리팅 활성화
      rollupOptions: {
        output: {
          // 청크 분리 최적화
          manualChunks: {
            'vendor': ['vue'],
            'socket': ['socket.io-client'],
            'i18n': ['vue-i18n'], // i18n 별도 청크
          },
        },
      },
    },
  }
})
