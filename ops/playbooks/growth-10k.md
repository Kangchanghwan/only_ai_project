# 10,000 목표 실행 계획 (2026-12-17 ~ 2027-01-14)

owner 2026-12-17 결정: 2027-01-14까지 GA4 28일 활성 사용자(원본) 10,000. 제약은 intent/goal.md가 우선(광고·결제·유료 홍보·봇·자기 트래픽·다계정·가짜 리뷰 금지).
일일 루틴(지표 수집, 네이버 블로그 화·목·금, velog·DEV.to 목, 디스콰이엇 토)은 그대로 돈다. 이 문서는 전략 실행(레버 1~4) 몫이고, **같은 날 같은 채널에 겹쳐 올리지 않는다.** 진단 근거는 intent 0057.

## 0. 숫자
- 12-17: 원본 2,385 / 보정 2,195, 7일 신규 806. 필요: 12-18~01-14 신규 약 9,700(1.033배 규칙, goal.md).
- 주별 점검선(신규, GA4 국가 표 합계 신규 사용자, 7일 창):

| 주 | 기간 | 점검선 | 판정일 | 미달 시 |
|---|---|---|---|---|
| 1 | 12-18~12-24 | 1,500 | 12-25(금) | 1,100 미만이면 현실 도달치를 다시 계산해 owner에게 보고 |
| 2 | 12-25~12-31 | 2,200 | 01-01(금) | 레버별 표로 남은 2주 재배분 |
| 3 | 01-01~01-07 | 2,800 | 01-08(금) | |
| 4 | 01-08~01-14 | 3,200 | 01-15(금) | 최종 판정 |

- 목표는 10,000 그대로 간다. 매주 금요일 실제 신규 값으로 레버별 효과를 다시 재고, 효과가 난 레버에 다음 주 배포·홍보를 몰아 점검선을 따라잡는다. 보고는 "무엇을 더 하면 닿는지"로 쓴다(owner 2026-12-17: 못 닿는다는 식의 전망은 쓰지 않는다).

## 1. 레버와 기대치 (가설)
| 레버 | 근거(0057) | 측정 | 기대치(가설) |
|---|---|---|---|
| 1. 영어 "online clipboard" CTR | 28일 79,912 노출, CTR 0.2%, 8.9위, 인도 68,154 | GSC 검색어 정확일치 + /en/ 페이지 | CTR 1%면 주 +130~160 클릭 |
| 2. 해외 언어 착지 페이지 | /ru/ CTR 6.9%, 러시아어 검색어 약 650 노출, /es/ 654·/vi/ 541·/pt/ 459 | GSC URL별(색인 확인일부터) | 언어당 주 +5~30 클릭 |
| 3. 한국 새 기능 페이지 | 한국 7일 신규 181 → 114 감소, 새 기능(폰 수정·OCR·위치 정보·영상) 착지 없음 | GSC URL별 + 네이버 서치어드바이저 | 페이지당 주 +3~20 클릭 |
| 4. 런칭·커뮤니티 | 28일 외부 유입 합 100명 안쪽, 런칭 1회가 유일한 급증 수단 | GA 첫 사용자 소스 | 성공 1회 +100~500 |
| (owner 결정 12-17) 가이드 GA 측정 | 가이드 HTML에 GA 태그 없음 | | **넣지 않는다**(owner). 가이드 효과는 GSC URL별 클릭으로 잰다 |

## 2. 배포 규칙 (daily-loop.md 3절 "배포 단위별 제한")
- 새 페이지 하루 최대 5(전략 실행 + 일일 루틴 합). 사이트 전체 영향(첫 화면 title·description, 공통 i18n, 앱 화면) 하루 1건. 기존 페이지는 판독일 전 재수정 금지. 변경마다 auto 브랜치 따로.
- 언어 홈 설명(ru·vi·pt·es·id seo.description)도 "공통 i18n"이라 사이트 전체 영향 1건으로 센다. 영어(0058)를 판독하는 동안 다른 언어 홈은 서로 독립 페이지라 하루 1개씩 돌린다. **제목은 바꾸지 않는다**(0001 교훈: 노출 대부분을 가진 착지 제목 변경 → 순위 이탈).
- 언어 가이드 폴더는 PR #207(허용 경로 추가)이 머지되기 전엔 자동 머지가 안 된다.
- 라이브 판정은 만든 실행이 하지 않고 하위 에이전트에 맡긴다(ship-change.md 5번).
- 새 URL: 같은 날 GSC 색인 요청 + 네이버 수집 요청(한국어), 판독은 색인 확인일부터(ship-change.md 7).

## 3. 4주 일정
| 날짜 | 레버 | 할 일 | 판독일 |
|---|---|---|---|
| 12-17(목) | 1 | intent 0058 /en/ 설명·첫 문단 배포(6aefc7e) | 3일 12-21, 7일 12-25, 14일 12-31 |
| 12-17(목) | 3 | intent 0059 한국 새 기능 페이지 5개 배포(폰 한글 수정, 폰 엑셀·워드 수정, 사진 글자 추출, 사진 위치 정보 지우기, 영상 자르기·변환) | 색인일 +7·+28 |
| 12-17(목) | 2 | PR #207 언어 폴더 허용(owner 머지 대기), 언어 페이지 5개 준비(ru·vi·pt·id·es) | |
| 12-18(금) | 2 | **완료** 언어 페이지 5개 배포(7415fc8, 보관 시간 문장 새 규칙으로 고쳐서) + GSC 색인 요청 5건 | 색인일 +7·+28 (12-24 URL 검사) |
| 12-18(금) | 사실 정정 | **완료** 앱 도움말 help.edit3 폰 OCR 정정(a5ba639, 24개 언어, 라이브 확인) | |
| 12-19(토) | 1' | **완료** /ru/ seo.description 붙여넣고 다른 기기에서 열기 순서로(0e7da71, intent 0063, 제목 유지, 라이브 확인) | 3일 12-22, 7일 12-26, 14일 01-02 |
| 12-17(목) | 4 | TinyLaunch 제출(공개 01-18), Fazier 배지 PR #208 머지 → **12-18 무료 제출 완료**(공개 12-18 17:00 KST), Slant 폐쇄로 제외 | 12-25 (GA 소스 fazier.com) |
| 12-19(토) | 4 | **완료** r/PWA 도움 댓글 2(링크·제품 언급 없음), StartupBase 무료 제출(Pending Review, https://startupbase.io/products/clipboard-share) | 12-26 |
| 12-20(일) | 1' | **완료** /vi/ seo.description 붙여넣고 다른 기기에서 열기 순서로(698e960, intent 0064, 제목 유지, 156자, 라이브 확인) | 3일 12-23, 7일 12-27, 14일 01-03 |
| 12-20(일) | 4 | **완료** r/PWA 도움 댓글 2(링크·제품 언급 없음, karma post 1 / comment 3). 런칭 글 준비: README 첫 화면이 한국어뿐이라 영어 소개 절 PR #212(owner 머지 필요, 12-22 23:00 전) | 12-22 |
| 12-21(월) | 1 | **완료** 0058 3일 순위 확인: /en/ 12-18 5.7위, online clipboard 5.5위 → 유지. 주간 표(레버별 유입)는 12-21 리포트 '10,000 전략 실행' 절 | |
| 12-21(월) | 2 | **완료** ru 2번째(peredat-tekst-s-telefona-na-kompyuter, 텍스트 폰→PC), es 2번째(pasar-archivos-del-celular-a-la-pc-sin-cable) ab9fee8, 라이브 200, GSC 색인 요청 2 | 색인일 +7·+28 |
| 12-21(월) | 4 | **완료** Fazier 미답 질문 3개 답글(게스트망 서브넷, 암호화·보관, 클라이언트 격리) | 12-25 (fazier.com) |
| 12-22(화) | 3 | **완료** 한국 새 페이지 3: word-to-pdf·excel-to-pdf·ppt-to-pdf(intent 0066, 'PDF로 변환' 기능, 라이브에서 더미 docx·xlsx·pptx 변환 확인). 오늘 새 페이지 합 4/5(일일 루틴 hwp-to-pdf 포함) | 색인일 +7·+28 |
| 12-22(화) | 4 | **완료** Reddit r/coolgithubprojects 링크 글 1회(11시대 게시, 이 서브레딧 양식상 설명은 본문 Markdown, AI 공개 포함, 필터 삭제 없음, intent 0061) | 12-23, 12-28 |
| 12-23(수) | 1' | **완료** 0064 /vi/ 3일: 12-20 5.0위·12-21 6.9위(GSC 12-21까지), 원복 기준(9.7위보다 나쁜 날 3일 연속) 해당 없음 → 유지 | 7일 12-27, 14일 01-03 |
| 12-23(수) | 4 | **완료** zhuima/awesome-cloudflare PR #431(文件分享·File Sharing 표 1줄씩, R2 저장만 Cloudflare라는 구조와 AI 사용 공개) https://github.com/zhuima/awesome-cloudflare/pull/431. 카페는 일일 루틴 수요일 슬롯이라 건너뜀. Reddit 글(12-22) 댓글 0·점수 0·삭제 없음 → 답할 것 없음 | 12-30 PR 상태, 12-28 Reddit 소스 7일 |
| 12-23(수) | 2·3 | **완료** 영어 hwp 가이드 2(/en/guide/hwp-to-pdf.html, /en/guide/open-hwp-file-without-hancom.html, intent 0067, 2eba323): 한국 문서를 받은 외국인 검색어 'hwp to pdf'·'open hwp file'. 라이브 영어 화면에서 더미 hwp로 메뉴·변환(약 12초, 1쪽, 그림 PDF)·편집기 확인. 라이브 판정은 별도 하위 에이전트 pass, GSC 색인 요청 2. 오늘 새 페이지 2(일일 루틴 몫 별도) | 색인일 +7·+28 (12-30 URL 검사) |
| 12-24(목) | 2·3 | **완료** 새 URL 15개 URL 검사(재요청 없음): 색인 3/15(photo-text-extract-ocr, photo-location-remove, es pasar-archivos). 나머지는 발견됨/크롤링됨-색인 안 됨. 언어 첫 페이지 0/5 | 12-31 다시 URL 검사 |
| 12-24(목) | 2·3 | **완료** 내부 링크 보강 141dc65(기존 가이드 4곳 관련 글 → video-trim-convert·phone-edit-hwp·word/excel/ppt-to-pdf, 영어 허브 → ru·es 2번째). 언어 홈(/es/ /pt/ /id/) → 그 언어 가이드 링크 PR #220(앱 화면, owner 머지 필요, 머지일이 그날의 전체 영향 1건) | 머지 +7일 URL 검사 |
| 12-24(목) | 3 | **완료** 한국 새 페이지 /guide/pdf-edit-without-program.html(intent 0069, 3263dad): 라이브 새 방에서 더미 PDF로 '수정' → 'PDF 편집' → '텍스트 편집'으로 기존 글자 수정·원본 덮어쓰기 저장·받은 PDF 글자 추출 확인. 폰 크기 에뮬레이션에선 PDF 글자가 안 고쳐져 'PC에서'로 씀. 같은 날 들어오는 링크 2곳(windows-to-iphone-file-transfer, send-file-with-password, a394949) | 색인일 +7·+28 |
| 12-24 교훈 | | 새 페이지 색인 속도가 병목(7일 지난 0059도 2/5). 다음 주 새 페이지는 먼저 들어오는 링크(색인된 기존 페이지·언어 홈) 2곳 이상을 같은 날 함께 단다 | |
| 12-25(금) | 판정 | **완료** 1주차 신규 1,011(GA 국가 표 합계 12-18~24, 점검선 1,500에 489 모자람, 전주 825보다 +186). 늘어난 몫은 google 자연검색 347 → 483(+136)과 qr 85 → 113(+28). /en/ 착지 신규 509, GSC /en/ 12-18~23 517클릭(전주 332, 8.4 → 6.4위). 런칭·커뮤니티 신규 합 약 10(HN 1·makerradar 2·github 1·velog 1·카페 5, fazier·reddit·startupbase 0). 표는 7절. 0058 7일은 일일 루틴이 판독(유지) | |
| 12-25(금) | 3 | **완료** 새 페이지 /guide/video-frame-to-photo.html(intent 0070, f4fcab5, 동영상 사진 추출 = owner #221 새 기능). 라이브 새 방에서 더미 영상(640×360)으로 '수정' → '이전/다음 프레임' → '이 장면 사진으로 저장'(F) → PNG 640×360 확인. 같은 날 들어오는 링크 3곳(색인된 photo-text-extract-ocr·photo-location-remove + video-trim-convert) + 허브 | 색인일 +7·+28 |
| 12-25(금) | 2·3 | **owner 머지 대기** PR #225: 첫 화면(/, /en/, /ja/, /ru/)에서 가이드 허브(/guide/ 등)로 1줄. 지금 첫 화면에서 허브로 가는 링크가 없다. 머지일이 그날 사이트 전체 영향 1건 | 머지 +7일 URL 검사 |
| 12-26(토) | 1·2 | **완료** 0063 /ru/ 7일 유지: 적용 전 7일 87클릭/1,110노출/7.8%/6.3위 → 후 72/919/7.8%/5.4위. 노리던 4개 검색어 CTR 0.8% → 1.8%, 주 검색어 사이트 노출 109 → 121(수요 유지). 줄어든 클릭은 GSC 표에 안 나오는 검색어(79 → 55)이고 노출 감소는 적용 전 12-15부터라 문구 탓이 아님. 14일 성공선 14.4클릭/일(01-02) | 01-02 |
| 12-26(토) | 1 | **완료** 영어 가이드 2(intent 0071, e9cc8d1): /en/guide/share-text-online.html('share text online' 69노출 10.3위, 'copy paste online' 60노출 14위 등), /en/guide/temporary-online-clipboard.html('temporary clipboard' 42·'internet clipboard' 95·'virtual clipboard' 36). 라이브 새 방 + Sub-profile 2개로 초대 링크 참가·보관 줄·Stop keeping·96KB 토스트·잠금 확인. 메인 검수에서 확인 안 된 문장 3개 뺌. 들어오는 링크: 색인된 send-text-from-phone-to-pc·share-clipboard-between-phone-and-pc 각 2줄 + e2ee 1줄 + 허브 | 색인일 +7·+28 (01-02 URL 검사) |
| 12-27(일) | 1' | **완료** 0064 /vi/ 7일 유지: 적용 전 2클릭/179노출/1.1%/6.2위 → 후 7/162/4.3%/5.9위. 늘어난 클릭은 브랜드·표 밖 검색어이고 "clipboard online"은 16노출 0클릭 4.8위로 그대로 → 01-03 14일에 이 검색어 클릭도 함께 본다 | 01-03 |
| 12-27(일) | 1 | **완료** 영어 새 기능 가이드 2(intent 0072, 0a459b7): /en/guide/edit-pdf-online.html, /en/guide/extract-frame-from-video.html. 12-29~30 몫을 당김. 라이브 영어 화면 새 방에서 더미 PDF('Total 120' → 'Total 150', 받은 PDF 텍스트 추출로 확인)와 더미 영상(640×360 PNG 저장, 방 원본 크기 그대로)으로 확인. 빈 화면 'On your own? Edit a file first' 카드로 업로드 없이 이 기기에서 편집하는 경로도 확인. 폰 크기 PDF는 글자가 안 바뀌어 'PC 기준'으로 씀. 들어오는 링크: 오래된 영어 가이드 2곳 + hwp-to-pdf + 허브 | 색인일 +7·+28 (01-03 URL 검사) |
| 12-28(월) | 1·4 | **완료** Reddit 7일: 글 점수 0·댓글 0·삭제 없음, GA 7일 신규 reddit 0 → 재게시 안 함. /en/ 외부 링크 1곳: uretgec/awesome-web-online-tools 'Clipboard Sharing' 분류에 제작자 제출(이슈 #492, 자동 검사 통과·묶음 경고 1개는 관리자 확인, intent 0061) | 12-30 승인·병합 여부 |
| 12-29(화) | 1·4 | **완료** 영어 사진 가이드 2(intent 0073, af2a11f): /en/guide/remove-location-from-photo.html('remove location/gps/exif from photo'), /en/guide/extract-text-from-image.html('extract text from image', 'image to text'). 라이브 영어 화면 새 방에서 더미 JPG(GPS·Make·Model)로 Location data > Remove location data > Download, 받은 파일은 EXIF 전부 비어 있음, 방 원본은 그대로. 더미 PNG 영어 3줄 OCR이 줄 단위로 일치(Get 뒤 약 7.6초, 도구 약 38 MB 한 번). 들어오는 링크: 색인된 영어 가이드 3곳 + 허브. 외부 링크 상태: awesome-cloudflare PR #431 병합(12-23), awesome-web-online-tools #492 승인·README 'Clipboard Sharing'에 /en/ 반영(12-28). URL 검사: 0067 hwp 2개 색인됨(12-24), 0071 2개 발견됨-미색인 | 색인일 +7·+28 (01-05 URL 검사), 01-04 GA 소스 github.com·uretgec.github.io |
| 12-30(수) | 1·4 | **완료** 영어 사진 편집 가이드 2(남는 슬롯까지 채움): /en/guide/blur-face-in-photo.html(intent 0074, f3642fb, 'blur face in photo'·'pixelate face online'·'blur license plate'), /en/guide/compress-image-online.html(intent 0075, 763563c, 'compress image online'·'reduce photo size'·'convert image to webp'). 라이브 영어 화면 새 방에서 더미 JPG·PNG로 Mosaic(영역 선택·Find faces·세기 2~100px)과 Compress & Convert(Under 500KB 2.71 MB → 499 KB, 1280px, PNG → WEBP) 확인, 받은 파일 Pillow 대조. 라이브 판정은 별도 하위 에이전트, GSC 색인 요청 2. /en/ 외부 링크 1곳: NHTanvir/awesome-no-signup-tools 'Text and File Sharing'에 PR #45(entries/clipboard-share.toml 1개, 12-29 외부 PR 병합 선례, 워크플로 관리자 승인 대기) | 01-01 PR #45 병합 여부, 01-06 두 페이지 URL 검사 |
| 12-31(목) | 판독·1·4 | **완료** 0058 14일 성공(일일 루틴 판독: /en/ 하루 48.1 → 87.3클릭, +82%, 8.5 → 6.4위, closed). 영어 사진 편집 가이드 2(intent 0076, 8b6d468): /en/guide/crop-image-online.html('crop image online'·'crop photo online'·'rotate image online'), /en/guide/add-arrow-to-screenshot.html('add arrow to screenshot'·'annotate screenshot online'·'add text to image online'). 라이브 영어 화면 새 방에서 더미 JPG·PNG로 Crop(1:1 → 1000x1000, Free 손잡이 1280x800 → 887x564, Right 회전 1000x1600)과 Draw(Arrow·Text·Highlighter, 6색·3크기, 1280x800 유지·픽셀 반영) 확인, 원본 그대로. 라이브 판정 별도 하위 에이전트, GSC 색인 요청 2. URL 재검사 17개(재요청 없음): 새로 색인 6(iphone-video·pc-to-pc·phone-video·word/excel/ppt-to-pdf), 0069 크롤링됨-미색인, 0070 발견됨-미색인, 언어 첫 페이지 0/5·ru 2번째 미색인, phone-edit-hwp·phone-edit-excel-word·vi 첫 페이지는 '알려지지 않은 URL'(200·canonical·index 정상, 들어오는 링크 있음). /en/ 외부 링크 1곳 더: amardeeplakshkar/awesome-no-signup-tools 'Quick Utilities'에 PR #135(1줄) | 01-03 PR #135·01-01 PR #45 병합 여부, 01-07 두 페이지 URL 검사 |
| 01-01(금) | 판정·1·1'·3·4 | **완료** 2주차 판정: 신규 1,308 / 2,200(7절 표). 늘어난 297명 중 305명이 구글 /en/. 바로 실행: 영어 새 기능 가이드 2(intent 0077, 8cdd71ff): /en/guide/trim-video-online.html('trim video online'·'convert video to mp4'·'mute video'·'extract audio from video'), /en/guide/remove-background-from-image.html('remove background from image'·'make background transparent'), 라이브 영어 화면 새 방에서 더미 영상·그림으로 확인(PC 전용, 폰 크기에는 Edit·Background 없음), 라이브 판정 별도 하위 에이전트, GSC 색인 요청. 한국어 미색인 가이드 4개(phone-edit-hwp·phone-edit-excel-word·pdf-edit-without-program·video-frame-to-photo)로 가는 관련 글 1줄을 색인된 5곳에(93820251). /id/ 설명 실험(intent 0078, aae63b39, 사이트 전체 영향 1건). /en/ 외부 링크: ishanvyas22/awesome-open-source-systems PR #62. 모든 언어 홈 프리렌더 본문의 한국어 두 단어 수정 PR #251(앱 코드, owner 머지) | 01-03 PR #62·#45, 01-04 0078 3일, 01-08 두 가이드 URL 검사 |
| 01-02(토) | 판독·1·3·4 | **완료** 0063 /ru/ 14일 rejected(168 → 150클릭, 12.0 → 10.7/일, 성공선 14.4 미달. CTR 7.28 → 8.57%, 6.11 → 5.06위, 노출 -24%가 원인, 문구 유지). 영어 새 기능 가이드 2(intent 0079, b2901abd): /en/guide/edit-word-document-online.html('edit word document online'·'edit docx online'·'edit excel file online'), /en/guide/convert-word-to-pdf-online.html('word to pdf online'·'convert docx to pdf'·'excel to pdf'·'powerpoint to pdf'). 라이브 영어 화면 새 방에서 더미 docx·xlsx·pptx로 Edit(새 탭 편집기, Save ▾ 3개, ⌘S는 원본 덮어씀)와 Convert to PDF(6~8초, 글자 PDF) 확인. 같은 커밋에 색인 보강 3줄(send-text → extract-text-from-image, transfer-photos → compress-image-online, files-and-images → remove-background-from-image). 라이브 판정 별도 하위 에이전트 pass, GSC 색인 요청 2. PR #251 머지 뒤 /en/ 색인 요청. URL 검사: share-text-online 색인됨, temporary-online-clipboard 발견됨-미색인. /en/ 외부 목록: marcopaganini/coolsites 'File Sharing' PR #233(01-01 외부 PR 병합 선례) | 01-03 PR #233·#62·#45, 01-09 두 가이드 URL 검사 |
| 01-03(일) | 1·1'·4 | 0064 /vi/ 14일 판독, 영어 새 기능 가이드 2(다음 후보: txt·csv 수정, 전자서명, 사진 PDF), 외부 목록 1곳(후보 okhosting/awesome-storage), PR #62·#45·#233 확인, ru 가이드 6개 URL 검사(0063 다음 레버) | |
| 01-04(월)~07(목) | 1·1'·3·4 | 매일 영어 새 기능 가이드 2 + /en/ 외부 목록 1곳. 사이트 전체 영향 슬롯은 언어 홈 설명 pt(01-05)·es(01-06) 순(0078 3일 확인 뒤). PR #251 머지 뒤 /en/ 재크롤 요청 | |
| 01-08(금) | 판정 | 3주차 점검선 2,800 | |
| 01-15(금) | 판정 | 최종 | |

## 4. 레버별 규칙
- 레버 1: /en/ 제목은 고정. 설명·첫 문단 실험은 한 번에 1개, 14일 판독 뒤 다음 안. 다음 후보: 오타형 검색어(online clipbord 등) 대응은 페이지 문구로 하지 않는다(키워드 채우기 금지).
- 레버 2: 그 언어 검색어로 제목, 기계 번역 복붙 금지, 라이브 화면 사실과 그 언어 i18n의 실제 버튼 이름만. 같은 주제 페이지끼리 hreflang으로 묶는다. 인도는 영어로 검색하므로 hi는 마지막.
- 레버 3: 라이브 화면에서 더미 파일로 확인한 사실만. 기존 가이드(PC 편집 등)와 겹치지 않게 "폰만으로" 같은 다른 검색 의도로.
- 레버 4: 채널 규칙·선례 먼저(community.md). 채널당 런칭 1회. Show HN은 owner가 직접(준비물만). 교사 인증이 필요한 곳은 owner 요청.

## 5. 보고
- 매일 끝: 변동사항 5줄 이내(7일 신규 / 필요 2,420, 오늘 배포, 런칭·커뮤니티, owner 요청, 막힘).
- 매주 금요일(점검선 판정일): "무엇이 몇 명을 데려왔나" 표. GA 첫 사용자 소스·랜딩 페이지 7일 신규 + GSC URL별 클릭(가이드는 GA에 안 잡힘). 이 문서 3절 일정을 실제 결과로 고친다.

## 6. owner 결정 기록 (2026-12-17)
- PR #207 승인·머지(언어 가이드 폴더 자동 머지 허용). 언어 페이지 5개는 원격 draft/20261218-lang-guides-1 → 12-18 auto 브랜치로.
- 가이드 페이지에 GA 태그는 넣지 않는다.
- 폰 OCR: 된다, 다만 느리다. 가이드·llms.txt는 이 사실로 고침(12-17). 앱 도움말 help.edit3(24개 언어, "OCR은 PC에서만")은 공통 i18n이라 12-18 사이트 전체 영향 슬롯에서 고친다(ru 설명 실험은 12-19로 하루 밀림).
- Fazier 무료 등록 진행(배지가 필요하면 그때 위치를 정함).
- Show HN: 에이전트가 제목·첫 댓글 글을 써서 owner에게 제출 링크로 준다. 게시는 owner.
- 방 연결 요청 낯선 기기: owner "누군가 마구잡이로 하는 듯" → 조치 없음.

## 7. 주간 판정 기록

### 1주차 (12-18~12-24, 판정 12-25): 신규 1,011 / 점검선 1,500
GA4 첫 사용자 소스/매체별 7일 신규(이번 주 vs 전주 12-11~17 825):

| 소스 | 1주차 | 전주 | 변화 | 레버 |
|---|---|---|---|---|
| google / organic | 483 | 347 | +136 | 1·2·3 (대부분 /en/) |
| (direct) / (none) | 309 | 297 | +12 | 두 번째 기기·재방문 |
| qr / empty_state | 113 | 85 | +28 | 방 초대(신규에 비례) |
| bing / organic | 36 | 25 | +11 | 1 |
| blog.naver.com(+m) | 23 | 6 | +17 | 일일 루틴 네이버 |
| cafe.naver.com(+m) | 5 | 16 | -11 | 일일 루틴 카페 |
| news.ycombinator.com | 1 | 13 | -12 | 4 (Show HN 잔여) |
| fazier·reddit·startupbase·dev.to | 0 | 0 | 0 | 4 |
| 기타(ping·chatgpt·gemini·makerradar·github·velog 등) | 약 41 | 약 36 | | |

GA 착지(신규): /en/ 509, / 405, /ru/ 33, /ja/ 18, /zh/ 9, /es/ 8 (가이드는 GA 태그 없음).
GSC URL별 클릭(12-18~23 6일 / 전주 7일): /en/ 517 / 332(6.4위 / 8.4위), /ru/ 50 / 95, / 18 / 27, /en/guide/send-text-from-phone-to-pc 9 / 12, /ja/ 8, /es/ 6 / 7. 한국어 새 가이드(0059·0065·0066·0069)는 색인 전이라 클릭 0~2. 국가별 GA 신규: 인도 252(전주 151), 한국 192(133), 미국 94(88), 러시아 41(59).

**판정과 다음 주에 몰 곳**: 효과가 난 레버는 레버 1(영어 /en/ 구글 순위 8.4 → 6.4위, 주 +136)이다. 레버 4(런칭·커뮤니티)는 1주차 신규가 10명 안쪽이고, 레버 2·3은 색인이 막혀 아직 클릭이 없다. 남은 3주에 신규 8,689(주 약 2,900)가 들어오려면:
1. /en/ "online clipboard"(주 6.4만 노출, CTR 0.17%, 6.4위)를 3위 안으로 올린다. 이 검색어 노출만으로 주 1,000명 이상이 더 들어올 수 있는 크기다(가설, 순위별 CTR 일반값 기준). 수단: /en/로 오는 외부 링크(영어 목록·디렉터리), 영어 가이드 확장(인접 검색어), 첫 화면 → 허브 링크(PR #225).
2. 색인 병목을 푼다: 새 페이지마다 색인된 페이지 2곳 이상에서 같은 날 링크, 첫 화면 → 허브(PR #225).
3. 새 페이지 슬롯은 영어부터 채운다(12-26~30 일정). 한국어는 owner 새 기능이 나올 때 1개씩(0070처럼).
4. qr 초대 신규는 전체 신규의 약 11%라 1~3이 늘면 같이 는다.

### 2주차 (12-25~12-31, 판정 01-01): 신규 1,308 / 점검선 2,200
GA4 첫 사용자 소스/매체별 7일 신규(이번 주 vs 1주차 1,011):

| 소스 | 2주차 | 1주차 | 변화 | 레버 |
|---|---|---|---|---|
| google / organic | 788 | 483 | +305 | 1 (거의 /en/) |
| (direct) / (none) | 327 | 309 | +18 | 두 번째 기기·재방문 |
| qr / empty_state(+global_tab) | 114 | 113 | +1 | 방 초대 |
| bing / organic | 31 | 36 | -5 | 1 |
| blog.naver.com(+m) | 12 | 23 | -11 | 일일 루틴 네이버 |
| velog.io | 6 | 0 | +6 | 일일 루틴 velog |
| github.com·nextgeeker.com | 2 | 1 | +1 | 4 (외부 목록 PR #431·#492·#135) |
| reddit·fazier·startupbase·HN | 0 | 1 | -1 | 4 |
| 기타(cn.bing·duckduckgo·yahoo·chatgpt·gemini·cafe·ping 등) | 약 28 | 약 45 | | |

GA 착지(신규): /en/ 866(1주차 509, +357), / 352(405, -53), /ru/ 39(33), /id/ 10(4), /ja/ 10(18), /pt/ 8(4), /es/ 8(8), /zh/ 7(9), /vi/ 4(5).
GSC URL별 클릭(12-25~12-31 / 12-18~12-24, 노출): 전체 약 1,080 / 745. /en/ 870 / 577(83,944 / 89,136노출, CTR 1.04% / 0.65%), /ru/ 81 / 67, / 25 / 19, 영어 가이드 합 약 38 / 29(send-text-from-phone-to-pc 14, transfer-photos-iphone-to-windows 7, files-and-images 6). 0071~0076 새 영어 가이드 12개는 상위 30 밖(색인 대기). 언어 홈: /id/ 8 / 1,207노출(0.7%), /pt/ 8, /vi/ 7, /es/ 6.
검색어: "online clipboard" 124클릭 / 43,345노출 / 5.4위(CTR 0.29%), "clipboard" 349 / 22,653 / 7.7위. 구글 인도 검색(01-01, hl=en gl=in)에서 /en/은 6번째, 우리 설명문이 그대로 스니펫으로 나온다. 위 5개는 도메인·앱 이름이 "online clipboard"인 곳이라 CTR은 순위에 묶여 있다.

**판정과 3주차에 몰 곳**: 늘어난 297명 중 305명이 구글 /en/에서 왔다. 효과가 난 레버는 여전히 레버 1 하나다(순위 8.5 → 5.4위로 클릭 1.5배). 레버 3(새 가이드 12개)은 색인 대기로 아직 0~1클릭, 레버 4(외부 목록 3곳 실림)는 직접 유입 2명이지만 /en/ 순위를 받치는 링크로 본다. 3주차 점검선 2,800에 닿으려면 1,492명이 더 필요하고, 그 크기를 가진 곳은 "online clipboard" 주 4.3만 노출과 "clipboard" 주 2.3만 노출뿐이다(3위 안이면 이 두 검색어만으로 주 1,000명 이상 더 들어올 크기, 가설). 그래서 3주차는:
1. /en/ 순위: /en/로 오는 외부 링크 하루 1곳(최근 30일 외부 PR 병합 선례가 있는 목록만). 01-01 ishanvyas22/awesome-open-source-systems PR #62.
2. 영어 새 기능 가이드 하루 2(01-01 trim-video-online·remove-background-from-image, 다음 후보: 오피스 문서 수정, txt·csv 수정, 워드·엑셀·PPT PDF 변환, 사진 PDF, 전자서명). 각 페이지에서 /en/로 링크.
3. 색인 병목: 색인된 가이드에서 미색인 가이드로 관련 글 1줄씩(01-01 한국어 5곳 93820251), 영어는 색인된 send-text·transfer-photos·files-and-images에서 새 영어 가이드로.
4. 언어 홈 설명(사이트 전체 영향 슬롯): ru·vi 방식(붙여넣고 다른 기기에서 열기)을 노출이 가장 큰 /id/(주 1,207노출, CTR 0.7%)부터, 다음 pt·es.
5. 모든 언어 홈 프리렌더 본문에 한국어 '붙여넣기'·'비밀번호로 잠그기'가 섞여 구글에 찍히는 문제(01-01 재현) → 앱 코드 PR(owner 머지).
