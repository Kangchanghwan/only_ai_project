# Intent: 워드·엑셀·PPT PDF 변환 착지 페이지 3개 (레버 3, 새 기능)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2026-12-22.
Trigger: intent 0065에서 hwp를 낸 'PDF로 변환'(파일 ⋯ 메뉴)은 docx·xlsx·pptx에도 메뉴가 있다. "워드 pdf 변환", "엑셀 pdf 변환", "ppt pdf 변환"은 한국어로 많이 찾는 검색어인데 이 기능을 다루는 페이지가 없다. growth-10k.md 레버 3(한국 새 기능 페이지), intent 0057.

## Change (자동 머지 허용 경로, auto/20261222-office-pdf-guides)
| URL | 노리는 검색어 |
|---|---|
| /guide/word-to-pdf.html | 워드 pdf 변환, docx pdf 변환, 워드 없이 pdf |
| /guide/excel-to-pdf.html | 엑셀 pdf 변환, xlsx pdf 변환, 엑셀 없이 pdf |
| /guide/ppt-to-pdf.html | ppt pdf 변환, 파워포인트 pdf 변환, 파워포인트 없이 pdf |
- 화면 사실은 2026-12-22 라이브에서 새 방을 만들어 더미 파일로 확인했다. docx(제목+3줄)는 약 6초에 1쪽 PDF 29.4 KB(글자 추출됨), xlsx(시트 2개, 각 3x3 숫자)는 약 5초에 2쪽 PDF 15.3 KB(숫자 추출됨), pptx(슬라이드 2장)는 약 6초에 2쪽 PDF 57.5 KB(글자 추출됨)가 나왔다. 메뉴는 '수정·PDF로 변환·QR 코드로 공유·삭제', 진행 카드는 'PDF 변환 중·올리는 중 0%→100%', 알림은 'PDF로 변환했어요: 파일이름.pdf'. 폰 390x844 에뮬레이션에서도 메뉴에 'PDF로 변환'이 보였다(변환 시간은 폰 크기에서 재지 않음). 시험 뒤 파일·PDF를 모두 삭제하고 방에서 나왔다.
- hwp-to-pdf 관련 글에 3개 링크, 각 페이지에서 hwp-to-pdf 링크. edit-office-files-without-office, phone-edit-excel-word 관련 글에 링크 1줄씩. 허브 guide/index.html(ItemList 38~40), sitemap·llms.txt·llms-full.
- 쓰지 않은 것: 큰 표·여러 장 PPT·서식이 복잡한 문서의 결과는 확인하지 않아 쓰지 않았고, 페이지에는 "받은 PDF를 열어 확인하세요"로만 적었다.

## Measure
intent 0059와 같은 기준. 색인일부터 7일·28일 뒤에 GSC URL별 클릭·노출과 네이버 서치어드바이저를 본다. GA4 convert_pdf 이벤트도 함께 본다.
- 성공(28일): 3개 합 노출 300 이상, 클릭 12 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.

## Result
- 2026-12-24 URL 검사(재요청 없음): word·excel·ppt-to-pdf 3개 모두 크롤링됨-색인 안 됨(12-23 크롤링). 조치: photo-to-pdf 관련 글에 3개, pc-bang-file-transfer에 word-to-pdf 링크(141dc65). 다음 URL 검사 12-31.
