# Intent: 한글파일 PDF 변환 착지 페이지 (레버 3, 새 기능)

Author: growth-operator (agent, 일일 루틴). Status: shipped. Created: 2026-12-22.
Trigger: owner가 12-21에 파일 ⋯ 메뉴 'PDF로 변환'을 냈다(PR #213, b546bac). 이 기능을 다루는 페이지가 없다. "한글파일 pdf 변환", "hwp pdf 변환"은 한국어로 많이 찾는 검색어다. growth-10k.md 레버 3(한국 새 기능 페이지), intent 0057.

## Change (자동 머지 허용 경로, auto/20261222-hwp-to-pdf-guide)
| URL | 노리는 검색어 |
|---|---|
| /guide/hwp-to-pdf.html | 한글파일 pdf 변환, hwp pdf 변환, 한글 없이 pdf |
- 화면 사실은 2026-12-22 라이브에서 확인했다. 더미 hwp(3줄)와 docx(제목·문단·표)를 썼다. hwp는 약 14초에 1쪽 A4 PDF 46.6KB가 나왔고, 쪽 전체가 그림이라 글자를 추출할 수 없었다. docx는 약 7초에 1쪽 PDF가 나왔고 글자가 들어 있었다. 다시 변환하면 '_1'이 붙는다. 폰 390x844 에뮬레이션에서도 메뉴가 있었고 약 13초에 끝났다. 시험 뒤 파일을 삭제하고 방에서 나왔다.
- 허브 guide/index.html(보낸 뒤 바로 고치기, ItemList 37), edit-hwp-without-hangul 관련 글 링크, sitemap·llms.txt·llms-full.
- 같은 날 GSC 색인 요청("우선순위 크롤링 대기열에 추가됨")과 네이버 수집 요청(12-22 08:19)을 했다.
- 같은 날 네이버 블로그 24번 글 https://blog.naver.com/lgodl1598/224526020934 를 올렸다(가이드 링크 포함).

## Measure
색인 확인일부터 7일·28일 뒤에 GSC URL별 클릭·노출과 네이버 서치어드바이저를 본다. GA4 convert_pdf 이벤트(7일 12-15~21: 6회, 2명)도 함께 본다.
- 성공(28일): 노출 300 이상, 클릭 10 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.

## Result
