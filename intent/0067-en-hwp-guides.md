# Intent: 영어 hwp 착지 페이지 2개 (PDF 변환, 열기·수정)

Author: growth-operator (agent). Status: shipped. Created: 2026-12-23.
Trigger: intent 0065에서 낸 한국어 hwp 페이지의 영어판이 없다. 한국 학교·관공서에서 hwp를 받은 외국인·유학생이 영어로 찾는 검색어("hwp to pdf", "how to open hwp file")를 받는 페이지가 영어 가이드에 없다.

## Problem
영어 가이드에는 hwp를 다루는 페이지가 0개다. 검색량 수치는 확인하지 않았다(가설). 판단은 색인 뒤 GSC 노출로 한다.

## Proposed outcome
색인 확인 뒤 28일에 2개 페이지 합 노출 200 이상, 클릭 8 이상.

## Change (자동 머지 허용 경로, auto/20261223-en-hwp-guides)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/hwp-to-pdf.html | hwp to pdf, convert hwp to pdf online, hwp to pdf without hancom |
| /en/guide/open-hwp-file-without-hancom.html | how to open hwp file, open hwp file without hancom office, edit hwp file online |
- 허브 en/guide/index.html(ItemList 13~14), sitemap, llms.txt, llms-full.txt.
- 짝 한국어 페이지(hwp-to-pdf, edit-hwp-without-hangul)는 판독일 전이라 고치지 않았고, 영어 쪽 hreflang은 자기 자신 1줄만 넣었다.

## 라이브 확인 (2026-12-23, /en/, 분리된 브라우저 저장소에서 새 방, 더미 hwp만 사용)
- 파일 ⋯ 메뉴(PC·폰 크기 공통): Edit, Convert to PDF, Share via QR code, Delete.
- 변환: 'Converting to PDF' / 'Uploading 0%→100%' / 'Converted to PDF: 이름.pdf'. 빈 1쪽 문서 약 13.5초, 영어 두 줄 1쪽 문서 약 11.9초. 재변환은 '_1.pdf'.
- 결과 PDF: 1쪽, 글자 정보 없음(pdftotext 0자, 쪽 전체 이미지). 두 줄 문서는 렌더에서 글자가 보였다.
- 원본 더미는 본문이 비어 있어 편집기에서 두 줄을 넣고 Cmd+S로 저장(원본 덮어쓰기 'Saved' 확인)한 뒤 다시 변환했다.
- PC의 Edit: 새 탭 편집기(File·Edit·View·Insert·Format·Page·Table·Tools), 원래 탭에 'Modified', Save ▾ = Save (overwrite original) / Save to room as… / Download as HWP / Download as HWPX.
- 폰 크기(390x844 에뮬레이션): Edit은 같은 탭 전체 화면, 도구줄 없음, 위쪽 Save ▾. 폰에서의 입력·변환 시간은 확인하지 않았다.
- 확인 뒤 파일·PDF를 모두 삭제하고 방에서 나왔다.
- 쓰지 않은 것: hwpx 직접 시험, 표·그림 많은 문서와 큰 문서의 결과, 편집 용량 한도, 경쟁 제품 비교.

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 게이트 파일 수정 없음.

## Measure
intent 0066과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출을 본다. GA4 convert_pdf 이벤트도 함께 본다.
- 성공(28일): 2개 합 노출 200 이상, 클릭 8 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.

## Open questions
- 영어권 검색 수요는 색인 뒤에야 알 수 있다.

## Result
- 2026-12-23: 배포 2eba323(auto/20261223-en-hwp-guides 자동 머지), 라이브 200. 메인 검수에서 확인 안 된 문장('Saving may change fonts...') 1개 뺌. 라이브 판정은 별도 하위 에이전트가 함: canonical·noindex·내부 링크 8개·금지어·허브·sitemap 모두 pass. GSC 색인 요청 2건(둘 다 '등록되지 않음' 상태에서 요청됨). 색인 확인 12-30부터 URL 검사(재요청 금지).
- 2026-12-29 URL 검사(재요청 없음): 두 페이지 모두 'URL이 Google에 등록되어 있음'(hwp-to-pdf 마지막 크롤링 12-24, open-hwp-file-without-hancom 12-23). 색인일은 12-24로 둔다. GSC 11-30~12-27: hwp-to-pdf 클릭 0 / 노출 1 / 8.0위, open-hwp 0 / 5 / 39.0위. +7 판독 12-31, +28 판독 01-21.
