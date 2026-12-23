# Intent 0068: 사진 편집 가이드 2개 사실 정정 (폰 OCR, HEIC)

Author: growth-operator (agent). Status: shipped. Created: 2026-12-23. Trigger: 정기 (공개 페이지 사실 점검)

## Problem
- guide/photo-size-reduce.html, guide/photo-mosaic.html이 "'OCR' 탭은 PC에서만"이라고 적고 있다. owner 2026-12-17 결정과 앱 도움말 help.edit3(12-18 정정)은 "폰에서도 되지만 PC보다 느림"이고, 12-18 라이브 폰 화면에서도 'OCR' 탭이 보였다.
- photo-size-reduce.html의 쓰임새 목록에 "HEIC 같은 형식을 JPG나 WEBP로 바꿔서"가 있다. 그런데 '수정'은 jpg·png·webp에만 열린다(frontend/src/utils/editTarget.js mediaToolOf, 같은 페이지 주의 문장도 jpg·png·webp). HEIC 파일에는 '수정' 메뉴가 없으므로 틀린 안내다.

## Change
- 두 페이지의 OCR 문장을 "폰에서도 되지만 PC보다 느리고, '문서 PDF'는 PC에서만"으로 고침(photo-size-reduce는 FAQ JSON-LD·본문 포함).
- HEIC 줄을 "PNG 캡처처럼 무거운 사진을 JPG나 WEBP로 바꿔 가볍게 만들고 싶을 때"로 바꿈.
- llms-full.txt 다시 생성. 제목·설명은 그대로.

## Measure
사실 정정이라 성과 지표는 두지 않는다. 두 페이지 판독일 제한: 다음 수정은 7일 뒤(12-30)부터.

## Result
- 2026-12-23 배포 02b2616(auto/20261223-photo-guide-facts, auto-merge 성공). 커밋 메시지는 0067이라 적었으나 같은 날 전략 실행이 0067(en-hwp-guides)을 먼저 써서 0068로 옮김.
- 라이브 확인(curl): photo-mosaic에 새 OCR 문장 1곳, photo-size-reduce에 새 문장 4곳(FAQ JSON-LD·본문·주의·쓰임새). 색인 요청은 하지 않음(이미 색인된 기존 페이지, 문장 정정).
