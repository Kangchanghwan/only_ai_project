#!/usr/bin/env node
/**
 * Prerender Script for SPA SEO
 *
 * 빌드된 SPA를 puppeteer로 렌더링하여 정적 HTML을 생성합니다.
 * 검색 엔진 봇이 완전한 HTML을 크롤링할 수 있도록 합니다.
 *
 * - 로컬 환경: puppeteer (bundled Chromium)
 * - Vercel/CI 환경: puppeteer-core + @sparticuz/chromium
 *
 * Usage: node scripts/prerender.mjs
 */

import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { writeFileSync, existsSync, mkdirSync } from 'fs'
import { createServer } from 'http'
import { readFile } from 'fs/promises'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const distDir = join(__dirname, '../dist')

// Vercel 또는 CI 환경 감지
const isVercel = process.env.VERCEL === '1'
const isCI = process.env.CI === 'true'
const isServerless = isVercel || isCI

// Prerender할 라우트 목록
// route → 프리렌더 시 고정할 로케일. localStorage 'user-locale'이 브라우저 언어보다 우선한다 (src/i18n/index.js resolveLocale)
const EN_KEYWORDS = [
  'online clipboard',
  'share clipboard between phone and PC',
  'copy paste between devices',
  'send files between phone and PC',
  'same Wi-Fi file transfer',
  'no sign-up file sharing',
  'screenshot sharing',
  'text sharing'
].join(', ')
const JA_KEYWORDS = [
  'オンラインクリップボード',
  'クリップボード 共有',
  'スマホ PC ファイル 転送',
  'Wi-Fi ファイル共有',
  'iPhone Windows 写真 転送',
  '登録不要',
  'アプリ不要'
].join(', ')
const RU_KEYWORDS = [
  'онлайн буфер обмена',
  'общий буфер обмена',
  'передать файл с телефона на компьютер',
  'передача файлов по Wi-Fi',
  'фото с iPhone на компьютер',
  'без регистрации',
  'аналог Snapdrop'
].join(', ')
const ZH_KEYWORDS = [
  '在线剪贴板',
  '剪贴板共享',
  '手机传文件到电脑',
  '手机电脑文件传输',
  '同一Wi-Fi文件传输',
  '免注册',
  '无需安装'
].join(', ')
const VI_KEYWORDS = [
  'clipboard online',
  'chia sẻ clipboard',
  'chuyển file điện thoại sang máy tính',
  'gửi file từ điện thoại sang máy tính qua wifi',
  'chuyển ảnh iPhone sang máy tính',
  'không cần đăng ký',
  'không cần cài app'
].join(', ')
const ES_KEYWORDS = [
  'portapapeles online',
  'compartir portapapeles',
  'pasar archivos del móvil al PC',
  'transferir archivos por Wi-Fi',
  'sin registro',
  'sin instalar'
].join(', ')
const PT_KEYWORDS = [
  'área de transferência online',
  'compartilhar área de transferência',
  'enviar arquivos do celular para o PC',
  'transferir arquivos por Wi-Fi',
  'sem cadastro',
  'sem instalar'
].join(', ')
const IT_KEYWORDS = [
  'appunti online',
  'condividere appunti',
  'trasferire file dal telefono al PC',
  'trasferimento file Wi-Fi',
  'senza registrazione',
  'senza app'
].join(', ')
const ID_KEYWORDS = [
  'clipboard online',
  'berbagi clipboard',
  'kirim file HP ke laptop',
  'transfer file lewat Wi-Fi',
  'tanpa daftar',
  'tanpa aplikasi'
].join(', ')
const DE_KEYWORDS = [
  'Online-Zwischenablage',
  'Zwischenablage teilen',
  'Dateien vom Handy auf den PC',
  'Dateien per WLAN übertragen',
  'ohne Anmeldung',
  'ohne App'
].join(', ')
const FR_KEYWORDS = [
  'presse-papiers en ligne',
  'partager le presse-papiers',
  'transférer des fichiers du téléphone au PC',
  'transfert de fichiers Wi-Fi',
  'sans inscription',
  'sans appli'
].join(', ')
const TR_KEYWORDS = [
  'çevrimiçi pano',
  'pano paylaşımı',
  'telefondan bilgisayara dosya aktarma',
  'Wi-Fi ile dosya aktarımı',
  'üyeliksiz',
  'uygulamasız'
].join(', ')
const HI_KEYWORDS = [
  'ऑनलाइन क्लिपबोर्ड',
  'क्लिपबोर्ड शेयर',
  'फोन से PC में फाइल ट्रांसफर',
  'Wi-Fi फाइल ट्रांसफर',
  'बिना साइन-अप',
  'बिना ऐप'
].join(', ')
const TH_KEYWORDS = [
  'คลิปบอร์ดออนไลน์',
  'แชร์คลิปบอร์ด',
  'ส่งไฟล์มือถือไปคอม',
  'โอนไฟล์ผ่าน Wi-Fi',
  'ไม่ต้องสมัคร',
  'ไม่ต้องติดตั้งแอป'
].join(', ')

const routes = [
  {
    path: '/',
    locale: 'ko',
    language: 'ko-KR',
    // ko는 index.html의 정적 keywords를 그대로 사용한다
    keywords: null,
    expect: {
      lang: '<html lang="ko"',
      canonical: 'https://www.clipboardapp.org/',
      headline: 'PC와 스마트폰 사이'
    }
  },
  {
    path: '/en/',
    locale: 'en',
    language: 'en-US',
    keywords: EN_KEYWORDS,
    expect: {
      lang: '<html lang="en"',
      canonical: 'https://www.clipboardapp.org/en/',
      headline: 'The online clipboard between',
      faqFirstQuestion: 'Is it really free?'
    }
  },
  {
    path: '/ja/',
    locale: 'ja',
    language: 'ja-JP',
    keywords: JA_KEYWORDS,
    expect: {
      lang: '<html lang="ja"',
      canonical: 'https://www.clipboardapp.org/ja/',
      headline: 'スマホとPCをつなぐオンラインクリップボード',
      faqFirstQuestion: '本当に無料ですか？'
    }
  },
  {
    path: '/ru/',
    locale: 'ru',
    language: 'ru-RU',
    keywords: RU_KEYWORDS,
    expect: {
      lang: '<html lang="ru"',
      canonical: 'https://www.clipboardapp.org/ru/',
      headline: 'Онлайн-буфер обмена между вашим телефоном и PC',
      faqFirstQuestion: 'Это правда бесплатно?'
    }
  },
  {
    path: '/zh/',
    locale: 'zh',
    language: 'zh-CN',
    keywords: ZH_KEYWORDS,
    expect: {
      lang: '<html lang="zh"',
      canonical: 'https://www.clipboardapp.org/zh/',
      headline: '手机与PC之间的在线剪贴板',
      faqFirstQuestion: '真的免费吗？'
    }
  },
  {
    path: '/vi/',
    locale: 'vi',
    language: 'vi-VN',
    keywords: VI_KEYWORDS,
    expect: {
      lang: '<html lang="vi"',
      canonical: 'https://www.clipboardapp.org/vi/',
      headline: 'Clipboard trực tuyến giữa điện thoại và PC của bạn',
      faqFirstQuestion: 'Có thực sự miễn phí không?'
    }
  },
  {
    path: '/es/',
    locale: 'es',
    language: 'es-ES',
    keywords: ES_KEYWORDS,
    expect: {
      lang: '<html lang="es"',
      canonical: 'https://www.clipboardapp.org/es/',
      headline: "El portapapeles online entre tu móvil y tu PC",
      faqFirstQuestion: "¿Es realmente gratis?"
    }
  },
  {
    path: '/pt/',
    locale: 'pt',
    language: 'pt-BR',
    keywords: PT_KEYWORDS,
    expect: {
      lang: '<html lang="pt"',
      canonical: 'https://www.clipboardapp.org/pt/',
      headline: "A área de transferência online entre seu celular e seu PC",
      faqFirstQuestion: "É mesmo gratuito?"
    }
  },
  {
    path: '/it/',
    locale: 'it',
    language: 'it-IT',
    keywords: IT_KEYWORDS,
    expect: {
      lang: '<html lang="it"',
      canonical: 'https://www.clipboardapp.org/it/',
      headline: "Gli appunti online tra il telefono e il PC",
      faqFirstQuestion: "È davvero gratuito?"
    }
  },
  {
    path: '/id/',
    locale: 'id',
    language: 'id-ID',
    keywords: ID_KEYWORDS,
    expect: {
      lang: '<html lang="id"',
      canonical: 'https://www.clipboardapp.org/id/',
      headline: "Clipboard online antara HP dan PC kamu",
      faqFirstQuestion: "Apakah benar-benar gratis?"
    }
  },
  {
    path: '/de/',
    locale: 'de',
    language: 'de-DE',
    keywords: DE_KEYWORDS,
    expect: {
      lang: '<html lang="de"',
      canonical: 'https://www.clipboardapp.org/de/',
      headline: "Die Online-Zwischenablage zwischen deinem Handy und deinem PC",
      faqFirstQuestion: "Ist es wirklich kostenlos?"
    }
  },
  {
    path: '/fr/',
    locale: 'fr',
    language: 'fr-FR',
    keywords: FR_KEYWORDS,
    expect: {
      lang: '<html lang="fr"',
      canonical: 'https://www.clipboardapp.org/fr/',
      headline: "Le presse-papiers en ligne entre votre mobile et votre PC",
      faqFirstQuestion: "Est-ce vraiment gratuit?"
    }
  },
  {
    path: '/tr/',
    locale: 'tr',
    language: 'tr-TR',
    keywords: TR_KEYWORDS,
    expect: {
      lang: '<html lang="tr"',
      canonical: 'https://www.clipboardapp.org/tr/',
      headline: "Telefonunuz ve PC'niz arasında online pano",
      faqFirstQuestion: "Gerçekten ücretsiz mi?"
    }
  },
  {
    path: '/hi/',
    locale: 'hi',
    language: 'hi-IN',
    keywords: HI_KEYWORDS,
    expect: {
      lang: '<html lang="hi"',
      canonical: 'https://www.clipboardapp.org/hi/',
      headline: "आपके फ़ोन और पीसी के बीच ऑनलाइन क्लिपबोर्ड",
      faqFirstQuestion: "क्या यह सचमुच मुफ़्त है?"
    }
  },
  {
    path: '/th/',
    locale: 'th',
    language: 'th-TH',
    keywords: TH_KEYWORDS,
    expect: {
      lang: '<html lang="th"',
      canonical: 'https://www.clipboardapp.org/th/',
      headline: "คลิปบอร์ดออนไลน์ระหว่างโทรศัพท์และพีซีของคุณ",
      faqFirstQuestion: "มันฟรีจริงๆเหรอ?"
    }
  }
]

/**
 * 저장 직전 정적 HTML을 검증한다. 하나라도 어긋나면 빌드를 실패시킨다.
 */
function assertOutput(html, route) {
  const fail = (msg) => { throw new Error(`[prerender ${route.path}] ${msg}`) }

  if (!html.includes('Prerendered for SEO')) fail('Prerendered 마커가 없습니다')
  if (!html.includes(route.expect.lang)) fail(`${route.expect.lang} 태그가 없습니다`)

  const canonical = html.match(/<link rel="canonical"[^>]*href="([^"]*)"/)
  if (!canonical) fail('canonical 링크가 없습니다')
  if (canonical[1] !== route.expect.canonical) fail(`canonical 불일치: ${canonical[1]} (기대: ${route.expect.canonical})`)

  if (!html.includes(route.expect.headline)) fail(`헤드라인 문구가 없습니다: ${route.expect.headline}`)
  if (html.includes('class="notification"')) fail('알림 토스트가 정적 HTML에 구워졌습니다')

  const keywords = html.match(/<meta name="keywords" content="([^"]*)"/)
  if (!keywords) fail('keywords meta가 없습니다')
  if (route.keywords && keywords[1] !== route.keywords) fail(`keywords 불일치: ${keywords[1]}`)

  // 한국어가 아닌 페이지의 구조화 데이터(JSON-LD)에 한글이 남으면 안 된다 (검색 엔진이 읽는다)
  if (route.path !== '/') {
    const blocks = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g) || []
    if (blocks.length < 4) fail(`JSON-LD 블록이 ${blocks.length}개뿐입니다 (기대: 4개 이상)`)
    const bad = blocks.find((b) => /[\uAC00-\uD7AF]/.test(b))
    if (bad) fail(`JSON-LD에 한글이 남았습니다: ${bad.slice(0, 120)}`)
  }

  if (route.expect.faqFirstQuestion) {
    const faq = html.match(/<script[^>]*id="ld-faq"[^>]*>([\s\S]*?)<\/script>/)
    if (!faq) fail('#ld-faq JSON-LD 블록이 없습니다')
    let parsed
    try { parsed = JSON.parse(faq[1]) } catch (e) { fail(`#ld-faq JSON 파싱 실패: ${e.message}`) }
    const first = parsed.mainEntity && parsed.mainEntity[0] && parsed.mainEntity[0].name
    if (first !== route.expect.faqFirstQuestion) fail(`FAQ 첫 질문 불일치: ${first} (기대: ${route.expect.faqFirstQuestion})`)
  }
}

// 간단한 정적 서버
// shellHtml: 빌드 직후의 원본 index.html. 프리렌더는 라우트마다 dist/index.html을 덮어쓰므로
// 디스크에서 다시 읽으면 다음 라우트가 이전 라우트의 프리렌더 결과 위에 렌더링된다.
function createStaticServer(dir, port, shellHtml) {
  return new Promise((resolve) => {
    const sendShell = (res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      res.end(shellHtml)
    }

    const server = createServer(async (req, res) => {
      const urlPath = req.url.split('?')[0]

      // '/' 와 확장자 없는 SPA 경로는 메모리에 보관한 원본 shell로 응답한다
      if (urlPath === '/' || !urlPath.split('/').pop().includes('.')) {
        sendShell(res)
        return
      }

      const filePath = join(dir, urlPath)

      try {
        const content = await readFile(filePath)
        const ext = filePath.split('.').pop()
        const mimeTypes = {
          'html': 'text/html',
          'js': 'application/javascript',
          'css': 'text/css',
          'json': 'application/json',
          'png': 'image/png',
          'svg': 'image/svg+xml',
          'ico': 'image/x-icon'
        }
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' })
        res.end(content)
      } catch {
        // 파일이 없으면 원본 shell 반환 (SPA fallback)
        sendShell(res)
      }
    })

    server.listen(port, () => {
      console.log(`Static server running at http://localhost:${port}`)
      resolve(server)
    })
  })
}

/**
 * 환경에 맞는 브라우저를 실행합니다
 */
async function launchBrowser() {
  if (isServerless) {
    // Vercel/CI 환경: puppeteer-core + @sparticuz/chromium
    console.log('Serverless 환경 감지 - puppeteer-core 사용')

    const chromium = await import('@sparticuz/chromium')
    const puppeteer = await import('puppeteer-core')

    return await puppeteer.default.launch({
      args: chromium.default.args,
      defaultViewport: chromium.default.defaultViewport,
      executablePath: await chromium.default.executablePath(),
      headless: chromium.default.headless
    })
  } else {
    // 로컬 환경: 일반 puppeteer
    console.log('로컬 환경 - puppeteer 사용')

    const puppeteer = await import('puppeteer')
    return await puppeteer.default.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    })
  }
}

/**
 * 폰 첫 화면(#mobile-boot, index.html)이 정적 HTML에 남아 있고(프리렌더가 지우지 않았고), 그 라우트 언어 문구로 채워졌는지 검증한다.
 * 마운트 표시 클래스(app-mounted)가 구워지면 폰에서 첫 화면이 영영 안 보이므로 함께 막는다.
 */
function assertMobileBoot(html, route) {
  const fail = (msg) => { throw new Error(`[prerender ${route.path}] ${msg}`) }
  const m = html.match(/<div id="mobile-boot"[^>]*>([\s\S]*?)<div id="app"/)
  if (!m) fail('#mobile-boot(폰 첫 화면)가 정적 HTML에 없습니다')
  if (/<html[^>]*class="[^"]*app-mounted/.test(html)) fail('html.app-mounted 가 구워졌습니다')
  if (!html.includes('html:not(.app-mounted) #mobile-boot')) fail('#mobile-boot critical CSS 가 없습니다')
  if (route.locale !== 'ko' && m[1].includes('다른 기기를 불러오세요')) fail('#mobile-boot 가 한국어 문구로 남아 있습니다(fillMobileBoot 미적용)')
}

// index.html의 폰트 CSS <link> (preload + onload 패턴). 프리렌더 결과물에서도 이 패턴이 유지되어야 한다.
const ASYNC_FONT_CSS = [
  'https://api.fontshare.com/v2/css?'
]

/**
 * 프리렌더된 HTML의 폰트 CSS 링크가 여전히 렌더 비차단(preload + onload) 패턴인지 검증합니다.
 * - <noscript> 밖: rel="preload" as="style" onload="...rel='stylesheet'" 링크가 정확히 1개, rel="stylesheet" 링크는 0개
 * - <noscript> 안: rel="stylesheet" 폴백 링크 존재
 * - 두 링크 모두 display=swap 유지
 */
function assertAsyncFontLinks(html) {
  // HTML 주석 안의 태그 텍스트가 검사에 섞이지 않도록 주석부터 제거한다.
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '')
  const noscriptBlocks = withoutComments.match(/<noscript>[\s\S]*?<\/noscript>/gi) ?? []
  const outsideNoscript = withoutComments.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '')
  const links = outsideNoscript.match(/<link\b[^>]*>/gi) ?? []

  for (const cssUrlPrefix of ASYNC_FONT_CSS) {
    const fontLinks = links.filter((tag) => tag.includes(cssUrlPrefix))
    const preloads = fontLinks.filter((tag) =>
      /\brel="preload"/.test(tag) && /\bas="style"/.test(tag) && /\bonload="[^"]*rel='stylesheet'[^"]*"/.test(tag)
    )
    const blocking = fontLinks.filter((tag) => /\brel="stylesheet"/.test(tag))
    const noscriptFallback = noscriptBlocks.some((block) => block.includes(cssUrlPrefix) && /\brel="stylesheet"/.test(block))
    const keepsSwap = fontLinks.every((tag) => tag.includes('display=swap'))

    if (preloads.length !== 1 || blocking.length !== 0 || !noscriptFallback || !keepsSwap) {
      throw new Error(
        `폰트 CSS 링크 검증 실패 (${cssUrlPrefix}): preload=${preloads.length} (기대 1), 렌더 차단 stylesheet=${blocking.length} (기대 0), ` +
        `noscript 폴백=${noscriptFallback}, display=swap 유지=${keepsSwap}`
      )
    }
  }
}

async function prerender() {
  console.log('Prerender 시작...\n')
  console.log(`환경: ${isVercel ? 'Vercel' : isCI ? 'CI' : '로컬'}`)

  // dist 폴더 확인
  if (!existsSync(distDir)) {
    console.error('Error: dist 폴더가 없습니다. 먼저 빌드를 실행하세요.')
    console.error('  npm run build')
    process.exit(1)
  }

  const port = 4173

  // 프리렌더 결과로 덮어쓰기 전의 원본 shell을 한 번만 읽어 둔다
  const shellHtml = await readFile(join(distDir, 'index.html'))
  const server = await createStaticServer(distDir, port, shellHtml)

  try {
    const browser = await launchBrowser()

    for (const route of routes) {
      console.log(`Rendering: ${route.path}`)

      const page = await browser.newPage()

      // 로케일 고정: localStorage와 navigator.language를 라우트에 맞게 주입한다
      await page.evaluateOnNewDocument((locale, language) => {
        // 앱이 소켓에 연결하지 않도록 하는 플래그 (src/App.vue onMounted)
        window.__PRERENDER__ = true
        try { localStorage.setItem('user-locale', locale) } catch {}
        Object.defineProperty(navigator, 'language', { get: () => language })
        Object.defineProperty(navigator, 'languages', { get: () => [language] })
      }, route.locale, route.language)
      await page.setExtraHTTPHeaders({ 'Accept-Language': route.language })

      // 구워지는 data-theme을 결정적으로 고정한다 (현재 프로덕션과 동일한 light)
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])

      // 네트워크 요청 대기 설정
      await page.goto(`http://localhost:${port}${route.path}`, {
        // networkidle0 은 외부 연결 하나가 늦게 끝나도 30초를 넘겨 빌드가 실패했다(2026-12-01 /ja/ /ru/).
        // 완성 여부는 아래 landing-content 대기와 HTML 검증이 판단하므로 networkidle2 로 완화한다.
        waitUntil: 'networkidle2',
        timeout: 60000
      })

      // Vue가 랜딩 섹션을 실제로 렌더링할 때까지 대기 (ko/en 모두 렌더링된다)
      await page.waitForSelector('[data-testid="landing-content"]', { timeout: 15000 })

      // 추가 대기 (동적 콘텐츠 로딩)
      await new Promise(resolve => setTimeout(resolve, 1000))

      // 일시적 요소(알림 토스트)는 정적 HTML에 굽지 않는다
      await page.evaluate(() => {
        document.querySelectorAll('[data-prerender-strip], [role="status"], [role="alert"]').forEach((el) => el.remove())
      })

      // 로케일별 keywords (ko는 index.html의 정적 값을 그대로 둔다)
      if (route.keywords) {
        await page.evaluate((keywords) => {
          const el = document.querySelector('meta[name="keywords"]')
          if (el) el.setAttribute('content', keywords)
        }, route.keywords)
      }

      // 폰트 CSS는 preload + onload 패턴(index.html 참고)이라 이 시점엔 onload가 rel을 stylesheet로 바꿔 놓은 상태다.
      // 그대로 직렬화하면 결과물이 다시 렌더 차단 스타일시트가 되므로 직렬화 전에 preload로 되돌린다.
      await page.evaluate(() => {
        document.querySelectorAll('link[as="style"]').forEach((link) => {
          link.rel = 'preload'
        })
      })

      // HTML 추출
      const html = await page.content()

      // 파일 경로 결정
      const filePath = route.path === '/'
        ? join(distDir, 'index.html')
        : join(distDir, route.path.replace(/^\/|\/$/g, ''), 'index.html')

      // 디렉토리 생성
      const fileDir = dirname(filePath)
      if (!existsSync(fileDir)) {
        mkdirSync(fileDir, { recursive: true })
      }

      // Prerendered 마커 추가 및 저장
      const finalHtml = html.replace(
        '</head>',
        '  <!-- Prerendered for SEO -->\n  </head>'
      )

      assertOutput(finalHtml, route)
      assertAsyncFontLinks(finalHtml)
      assertMobileBoot(finalHtml, route)

      writeFileSync(filePath, finalHtml)
      console.log(`  OK ${route.path} -> ${filePath} (lang/canonical/headline/keywords/no-toast/async-fonts/mobile-boot 검증 통과)`)

      await page.close()
    }

    await browser.close()
    console.log('\nPrerender 완료!')

  } catch (error) {
    console.error('Prerender 실패:', error.message)
    process.exit(1)
  } finally {
    server.close()
  }
}

prerender()
