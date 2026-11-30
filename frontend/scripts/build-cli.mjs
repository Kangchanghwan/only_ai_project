/**
 * clipshare(터미널 클라이언트)를 단일 파일로 묶어 dist/cli/ 에 만든다.
 *   dist/cli/clipshare.mjs   socket.io-client·qrcode 까지 포함한 Node 18+ 용 ESM 한 파일
 *   dist/cli/install.sh      curl -fsSL https://www.clipboardapp.org/cli/install.sh | sh
 * 빌드 산출물은 커밋하지 않는다. `npm run build` 와 `npm run build:seo` 가 vite build 뒤에 이 스크립트를 부른다.
 * 직접 실행: node scripts/build-cli.mjs [출력 폴더(기본 dist/cli)]
 */
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const frontend = path.resolve(here, '..')
const cli = path.resolve(frontend, '..', 'cli')
const outDir = path.resolve(process.argv[2] || path.join(frontend, 'dist', 'cli'))

fs.mkdirSync(outDir, { recursive: true })
await build({
  entryPoints: [path.join(cli, 'src', 'cli.js')],
  outfile: path.join(outDir, 'clipshare.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  minify: false,
  legalComments: 'none',
  // codeJoin.js 가 vue 의 ref 만 쓴다: vue 전체(템플릿 컴파일러 포함, 번들 2MB) 대신 반응성 모듈만 쓴다
  alias: { vue: path.join(cli, 'src', 'vue-shim.js') },
  mainFields: ['module', 'main'],
  define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(frontend, 'node_modules')],
  external: ['bufferutil', 'utf-8-validate'],
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire as __csCreateRequire } from "node:module";\nconst require = __csCreateRequire(import.meta.url);'
  },
  logLevel: 'warning'
})
fs.copyFileSync(path.join(cli, 'install.sh'), path.join(outDir, 'install.sh'))
fs.chmodSync(path.join(outDir, 'clipshare.mjs'), 0o755)

// npm 공개용 패키지(dist/npm/): 같은 번들 + package.json(버전은 ua.js 의 VERSION) + README + LICENSE. 기본 출력일 때만 만든다.
// 확인: cd dist/npm && npm pack --dry-run   (publish 는 소유자 승인 뒤에만)
if (!process.argv[2]) {
  const npmDir = path.join(frontend, 'dist', 'npm')
  fs.mkdirSync(npmDir, { recursive: true })
  const version = /VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(cli, 'src', 'ua.js'), 'utf8'))?.[1]
  if (!version) throw new Error('VERSION not found in cli/src/ua.js')
  const pkg = { ...JSON.parse(fs.readFileSync(path.join(cli, 'npm', 'package.json'), 'utf8')), version }
  fs.writeFileSync(path.join(npmDir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
  fs.copyFileSync(path.join(cli, 'npm', 'README.md'), path.join(npmDir, 'README.md'))
  fs.copyFileSync(path.join(frontend, '..', 'LICENSE'), path.join(npmDir, 'LICENSE'))
  fs.copyFileSync(path.join(outDir, 'clipshare.mjs'), path.join(npmDir, 'clipshare.mjs'))
  fs.chmodSync(path.join(npmDir, 'clipshare.mjs'), 0o755)
  console.log(`[cli] npm package ${path.relative(process.cwd(), npmDir)} (clipshare@${version})`)
}
console.log(`[cli] ${path.relative(process.cwd(), outDir) || '.'}/clipshare.mjs ${(fs.statSync(path.join(outDir, 'clipshare.mjs')).size / 1024).toFixed(0)}KB`)
