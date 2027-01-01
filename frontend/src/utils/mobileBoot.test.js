import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ko from '../i18n/locales/ko.json'
import en from '../i18n/locales/en.json'
import { fillMobileBoot, finishMobileBoot } from './mobileBoot'

const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
const get = (o, k) => k.split('.').reduce((a, p) => a?.[p], o)
const fmt = (s, a = {}) => String(s).replace(/\{(\w+)\}/g, (_, n) => a[n])
const tOf = (loc) => (k, a) => fmt(get(loc, k), a)

describe('index.html 모바일 첫 화면(#mobile-boot)', () => {
  it('#app 바깥에 있고 누를 수 없는 그림이다(aria-hidden, inert)', () => {
    const i = html.indexOf('id="mobile-boot"')
    expect(i).toBeGreaterThan(html.indexOf('<body>'))
    expect(i).toBeLessThan(html.indexOf('<div id="app">'))
    expect(html).toMatch(/<div id="mobile-boot" aria-hidden="true" inert>/)
  })
  it('critical CSS: 639.98px 이하에서만 보이고, 마운트 전엔 #app 을 화면에서만 숨긴다(DOM 유지)', () => {
    expect(html).toMatch(/#mobile-boot \{ display: none; \}/)
    expect(html).toMatch(/@media \(max-width: 639\.98px\) \{\s*html:not\(\.app-mounted\) #app \{ display: none; \}/)
    expect(html).toMatch(/html:not\(\.app-mounted\) #mobile-boot \{ display: block; position: fixed; inset: 0;/)
    expect(html).toMatch(/html\.app-mounted #mobile-boot \{ display: none; \}/)
  })
  it('저장된 테마를 첫 페인트 전에 적용하는 스크립트가 body 시작에 있다', () => {
    const body = html.slice(html.indexOf('<body>'))
    expect(body.indexOf("clipboard-share-theme")).toBeGreaterThan(-1)
    expect(body.indexOf("clipboard-share-theme")).toBeLessThan(body.indexOf('id="mobile-boot"'))
  })
  it('빈 방 첫 프레임 구성: 상단 바·초대 카드·입력 카드·사용법 줄·브랜드 줄·하단 탭', () => {
    for (const k of ['shareScope.ip', 'mobile.inviteChip', 'inviteCard.title', 'inviteCard.share', 'inviteCard.showQr', 'inviteCard.hintIp', 'mobile.placeholder', 'file.chooseFiles', 'mobile.send', 'lock.helperOff', 'text.keepLine', 'mobile.helpHint', 'app.title', 'mobile.brandTagline', 'mobile.navShare', 'mobile.navRooms', 'mobile.navSettings']) {
      expect(html, k).toContain(`data-boot="${k}"`)
    }
  })
  it('첫 페인트가 완전 불투명이다: 페이드·opacity·transition·animate 클래스가 없다', () => {
    const boot = html.slice(html.indexOf('<div id="mobile-boot"'), html.indexOf('<div id="app">'))
    expect(boot).not.toMatch(/tab-fade|nav-fade|opacity|transition|animate-/)
  })
  it('정적 ko 문구가 ko 번역과 같다(앱 문구가 바뀌면 이 시험이 알려 준다)', () => {
    const doc = new DOMParser().parseFromString(html.slice(html.indexOf('<div id="mobile-boot"'), html.indexOf('<div id="app">')), 'text/html')
    const els = [...doc.querySelectorAll('[data-boot]')]
    expect(els.length).toBeGreaterThan(15)
    for (const el of els) {
      const args = el.dataset.bootArgs ? JSON.parse(el.dataset.bootArgs) : undefined
      const first = [...el.childNodes].find((n) => n.nodeType === 3)
      expect((first ? first.nodeValue : el.textContent).trim(), el.dataset.boot).toBe(fmt(get(ko, el.dataset.boot), args))
    }
  })
})

describe('#mobile-boot 번역 누락 방지', () => {
  it('채운 뒤에는 한국어 글자가 남지 않는다(한국어 문구에 data-boot 를 빼먹으면 다른 언어 정적 HTML에 그대로 남는다)', () => {
    const doc = new DOMParser().parseFromString(html.slice(html.indexOf('<div id="mobile-boot"'), html.indexOf('<div id="app">')), 'text/html')
    fillMobileBoot(tOf(en), doc)
    expect(doc.body.textContent.match(/[^\n]*[가-힣][^\n]*/g)).toBeNull()
  })
})

describe('fillMobileBoot / finishMobileBoot', () => {
  beforeEach(() => {
    document.documentElement.className = ''
    document.body.innerHTML = html.slice(html.indexOf('<div id="mobile-boot"'), html.indexOf('<div id="app">'))
  })
  it('프리렌더: 라우트 언어 문구로 채운다(아이콘은 그대로)', () => {
    fillMobileBoot(tOf(en))
    expect(document.querySelector('[data-boot="inviteCard.title"]').textContent).toBe(en.inviteCard.title)
    const hint = document.querySelector('[data-boot="mobile.helpHint"]')
    expect(hint.firstChild.nodeValue).toBe(en.mobile.helpHint)
    expect(hint.querySelector('svg')).not.toBeNull()
    expect(document.querySelector('[data-boot-receivers]').textContent).toContain(en.pair.statusConnecting)
  })
  it('마운트 뒤: 첫 화면을 지우고 html.app-mounted 를 단다', () => {
    finishMobileBoot(document, {})
    expect(document.getElementById('mobile-boot')).toBeNull()
    expect(document.documentElement.classList.contains('app-mounted')).toBe(true)
  })
  it('프리렌더 중에는 지우지 않는다(정적 HTML에 남겨야 함)', () => {
    finishMobileBoot(document, { __PRERENDER__: true })
    expect(document.getElementById('mobile-boot')).not.toBeNull()
    expect(document.documentElement.classList.contains('app-mounted')).toBe(false)
  })
})
