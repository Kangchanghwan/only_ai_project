# Intent: PDF 수정 착지 페이지 1개 (레버 3, 새 기능)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2026-12-24.
Trigger: 파일 ⋯ 메뉴의 '수정'은 pdf도 연다(editTarget.js OFFICE, ko.json help.edit2). 그런데 PDF 수정만 다루는 페이지가 없다. growth-10k.md 레버 3(한국 새 기능 페이지), intent 0057.

## Change (자동 머지 허용 경로, auto/20261224-pdf-edit-guide)
| URL | 노리는 검색어 |
|---|---|
| /guide/pdf-edit-without-program.html | pdf 수정, pdf 편집 무료, pdf 수정 프로그램 없이, pdf 글자 수정 |
- 화면 사실은 2026-12-24 라이브에서 새 방을 만들어 더미 PDF(2쪽, 영어·숫자, 1019 B)로 확인했다. 메뉴는 '수정·QR 코드로 공유·삭제'. PC에서는 편집기가 새 탭으로 열리고 'PDF 편집' > '텍스트 편집'으로 'Price 1200'을 'Price 1500'으로 고쳤다. '저장 ▾'는 '저장 (원본 덮어쓰기)·다른 이름으로 방에 저장·내려받기'. 원본 덮어쓰기 뒤 6.6 KB가 됐고 받은 PDF에서 'Price 1500'이 추출됐다. 390x844 에뮬레이션에서는 '저장 ▾'와 닫기만 있는 화면으로 열렸고 글자는 바뀌지 않았다. 시험 파일을 삭제하고 방에서 나왔다.
- 허브 guide/index.html(ItemList 41), sitemap·llms.txt·llms-full.
- 쓰지 않은 것: 스캔본, 한글 글자 PDF, 큰 PDF, '다른 이름으로 방에 저장'·'내려받기' 결과, 실제 폰, 걸리는 시간.

## Measure
intent 0059와 같은 기준. 색인일부터 7일·28일 뒤에 GSC URL별 클릭·노출과 네이버 서치어드바이저를 본다.
- 성공(28일): 노출 150 이상, 클릭 6 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.

## Result
