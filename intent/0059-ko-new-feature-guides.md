# Intent: 한국 새 기능 착지 페이지 5개 (레버 3)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2026-12-17.
Trigger: ops/playbooks/growth-10k.md 레버 3. intent 0057: 한국 7일 신규 181 → 114 감소, 새 기능 검색 착지 없음.

## Change (자동 머지 허용 경로, auto/20261217-ko-feature-guides 2753eaa)
| URL | 노리는 검색어 |
|---|---|
| /guide/phone-edit-hwp.html | 핸드폰 한글파일 수정, 휴대폰 hwp 수정 |
| /guide/phone-edit-excel-word.html | 핸드폰 엑셀 수정, 휴대폰 워드 수정 |
| /guide/photo-text-extract-ocr.html | 사진 글자 추출, 이미지 텍스트 추출 |
| /guide/photo-location-remove.html | 사진 위치정보 삭제, 사진 GPS 지우기 |
| /guide/video-trim-convert.html | 동영상 자르기 사이트, mov mp4 변환 |
- 화면 사실은 2026-12-17 라이브에서 더미 파일(docx·xlsx·GPS 넣은 jpg·글자 png·캔버스로 만든 3초 mp4)로 확인. 폰은 390x844 에뮬레이션. 시험 뒤 파일 삭제·방 나감.
- 허브 guide/index.html, 관련 글 링크: photo-size-reduce(→OCR·위치), phone-video-to-pc-transfer(→영상), office-pc-file-transfer-without-messenger(→폰 hwp·엑셀워드). sitemap·llms.txt·llms-full.
- 발견: 폰 화면 크기에서 사진 편집기에 'OCR' 탭이 보였다. 앱 도움말 help.edit3와 photo-to-pdf 가이드는 "OCR은 PC에서만"이라 적혀 있어 어긋난다(owner 확인 필요, 실제 폰 기기는 미확인).

## Measure
색인 확인일부터 7일·28일. GSC URL별 클릭·노출, 네이버 서치어드바이저. 가이드는 GA 태그가 없어 GA 랜딩에 안 잡힌다.
- 성공(28일): 5개 합 노출 500 이상, 클릭 20 이상. 21일 미색인 페이지는 그 자체를 결과로.

## Result
- 2026-12-24 URL 검사(재요청 없음): 색인됨 2/5. photo-text-extract-ocr·photo-location-remove = 색인 생성됨. video-trim-convert = 크롤링됨-색인 안 됨(12-23 크롤링). phone-edit-hwp = 발견됨-색인 안 됨. phone-edit-excel-word = 'Google에 아직 알려지지 않은 URL'. 색인일 기준 판독: 색인된 2개는 12-24부터 7일(12-31)·28일(01-21). 조치: 같은 날 내부 링크 보강(141dc65): iphone-video-to-pc-transfer·kakaotalk-video-to-pc → video-trim-convert, pc-bang-file-transfer → phone-edit-hwp·word-to-pdf. 미색인 3개는 12-31에 다시 URL 검사(21일 기준 01-07).
