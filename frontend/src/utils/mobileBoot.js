/**
 * 모바일 첫 화면(index.html #mobile-boot) 도우미.
 * - fillMobileBoot: 프리렌더 때 라우트 언어의 문구로 채운다(정적 HTML에 그 언어가 구워지도록). 요소의 data-boot 가 i18n 키다.
 * - finishMobileBoot: 앱이 마운트되면 첫 프레임 그림을 지우고 실제 화면을 보인다. 프리렌더 중에는 지우지 않는다(정적 HTML에 남겨야 하므로).
 */
export function fillMobileBoot(t, doc = document) {
  doc.querySelectorAll('#mobile-boot [data-boot]').forEach((el) => {
    let args
    try { args = el.dataset.bootArgs ? JSON.parse(el.dataset.bootArgs) : undefined } catch { args = undefined }
    const text = t(el.dataset.boot, args)
    // 안에 아이콘(svg)이 있으면 앞쪽 글자만 바꾼다
    const first = [...el.childNodes].find((n) => n.nodeType === 3)
    if (first) first.nodeValue = text
    else if (el.children.length === 0) el.textContent = text
  })
  const rec = doc.querySelector('#mobile-boot [data-boot-receivers]')
  if (rec) rec.textContent = ` · ${t('text.receiversCount', { count: 0 })} · ${t('text.deliverOnJoin')}`
}

export function finishMobileBoot(doc = document, win = window) {
  if (win.__PRERENDER__) return
  doc.documentElement.classList.add('app-mounted')
  doc.getElementById('mobile-boot')?.remove()
}
