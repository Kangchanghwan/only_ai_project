# Ship a change

## 공통
1. 오늘 worktree에서 브랜치 생성: `git switch -c auto/YYYYMMDD-<slug>` (허용 경로 밖이면 `pr/...`).
2. 변경 → `node ops/scripts/check-seo.mjs` → `node ops/scripts/check-allowlist.mjs origin/master` → 커밋한 뒤 `node ops/scripts/check-auto-safety.mjs origin/master` 로 로컬 확인.
   (로컬 샌드박스는 rollup 네이티브 모듈이 막혀 vitest를 못 돌린다. 테스트는 Actions에 맡긴다.)
3. 커밋 메시지: `<type>(<scope>): <요약> (intent NNNN)`. 본문에 근거 수치 1줄.
4. `git push origin HEAD`. auto/* 는 Actions가 게이트 통과 시 master로 머지하고 브랜치를 지운다.
5. 3~5분 뒤 Actions 결과를 확인한다. 실패면 로그를 읽고 같은 브랜치에 수정 커밋 (최대 2회). 그래도 실패면 브랜치를 남기고 보고.
   **라이브 판정은 만든 실행이 하지 않는다** (owner 결정 2026-12-22, COMPANY.md "만든 담당이 스스로 채점하지 않는다").
   - 하위 에이전트 1개(claude-code, claude-haiku-5-5)에 맡긴다. 그날 배포분은 한 번에 묶어 넘긴다.
   - 넘길 것: 커밋 해시, 라이브 URL, intent에 배포 전에 적은 성공 기준, 페이지에 쓴 제품 사실 문장 목록. 넘기지 않을 것: 만든 과정, 내 의견, 예상 결과.
   - 판정자가 볼 것: URL 200, title·description·canonical이 intent와 같은지, 새 링크가 열리는지, 사실 문장이 지금 라이브 앱 화면이나 origin/master 코드와 맞는지. 항목마다 통과/실패와 근거(DOM 값 또는 파일:줄)를 적는다. 판정자는 고치지 않는다.
   - 실패 항목은 만든 실행이 고치고 다시 판정받는다(최대 2회). 판정을 못 받았으면 보고에 "미검증"으로 적고 통과로 쓰지 않는다.
6. 새 URL을 만들었으면 같은 날 GSC URL 검사 → "색인 생성 요청", 네이버 서치어드바이저 요청 → 웹 페이지 수집(입력은 https:// 포함 전체 URL)을 한다. IndexNow는 구글에 가지 않는다. 새 페이지는 허브뿐 아니라 이미 노출이 있는 기존 가이드 1곳의 "관련 글"에서도 링크한다. 다음 실행 때 URL 검사가 "알려지지 않은 URL"이면 다시 확인 대상에 올린다. (2026-10-10 추가: 10-03~10-08 가이드 6개가 구글에 미발견 상태였음)
7. **판독 시작일 = 색인 확인일** (owner 결정 2026-10-29). 새 URL을 만든 intent는 다음 실행부터 GSC URL 검사로 "URL이 Google에 등록되어 있음"을 처음 확인한 날을 intent에 `Indexed: YYYY-MM-DD`로 적는다(확인할 때까지 실행마다 1회, 같은 URL 색인 재요청은 하지 않음). 7일·28일 판독은 그날부터 센다. 배포 후 21일이 지나도 색인이 안 되면 Result에 "21일 미색인"으로 기록하고 intent 0024처럼 차별점 정리 대상 큐에 넣는다. 기존 페이지만 고친 intent(제목·본문 수정)는 지금처럼 배포일부터 센다.

## 가이드 페이지 새로 만들기
- `frontend/public/guide/`(한국어) 또는 `frontend/public/en/guide/`(영어). 기존 페이지와 `<style>` 블록을 바이트 단위로 동일하게 복사한다.
- 필수: title 70자 이하, meta description 50자 이상, canonical(자기 URL), og 태그, HowTo/FAQPage JSON-LD, 허브(`guide/index.html` 또는 `en/guide/index.html`) 링크 추가.
- 같은 커밋에서 `sitemap.xml`과 `llms.txt`에 URL 추가 (check-seo가 둘의 일치를 검사한다).
- 키워드 선택: 서치어드바이저/GSC 실제 유입 키워드 중 아직 페이지가 없는 것 > 주간 리포트 제안 > 영어권 대체재 키워드(snapdrop, pairdrop, airdrop for windows, online clipboard).
- 제품 사실은 라이브 사이트와 코드에서 확인한 것만. 금지 문구는 ops/content-rules.json.

## 메타·카피 수정
- 앱 화면 메타는 `frontend/src/i18n/locales/*.json`의 메타 키. 영어만 바꿔도 되지만 키를 지우거나 새로 만들면 21개 로케일 모두에 넣어야 i18n 테스트가 통과한다.

## PR (허용 경로 밖)
- 브라우저로 `https://github.com/Kangchanghwan/only_ai_project/compare/master...pr/<branch>` 에서 PR 생성. 본문: 연결 intent, 변경 이유, 위험, 롤백 방법.
- 머지는 owner만 한다.

## 배포 뒤 고정 시험 (owner 결정 2026-12-30)
화면·백엔드 코드를 배포하면 매번 같은 시험을 통과해야 "배포 완료"로 보고한다. 바꾼 기능만 확인하는 것으로 대신하지 않는다.
- 내용: `frontend/scripts/smoke-prod.mjs`. 기기 2대, 그룹 방, 파일 50개로 업로드 → 탭 복귀 5번 → 새로고침 → 받기 → 삭제. 거절(429)·서버 오류·화면 오류 0건과 요청 수 기준을 숫자로 판정한다.
- 화면 코드: master에 머지되면 Actions의 smoke가 Vercel 배포를 기다렸다가 자동으로 돈다. 결과를 확인하고 보고에 적는다.
- 백엔드: `deploy-backend.sh release` 뒤에 Actions → smoke → Run workflow (또는 `cd frontend && npm run smoke`).
- 실패하면 보고 맨 위에 적고, 이번 배포 탓이면 되돌린다. 기준(LIMITS)을 올려서 통과시키지 않는다. 기능이 바뀌어 요청이 늘어야 한다면 이유를 PR에 적고 owner 승인을 받는다.
- 가이드·문구만 바꾼 auto/* 배포는 대상이 아니다.
- 파일 수백 개 시험은 운영에서 하지 않는다 (같은 IP의 실제 사용자와 요청 한도를 나눠 쓴다). 별도 서버에서 하는 안은 보류 중이다.

## 롤백
- 배포 후 라이브 사이트가 깨지면 즉시 `git revert <sha>` 를 auto/YYYYMMDD-revert 로 푸시 (원래 변경이 auto였다면 revert도 같은 경로라 게이트 통과, PR 변경이면 owner에게 즉시 알림). 보고에 최우선으로 적는다.
