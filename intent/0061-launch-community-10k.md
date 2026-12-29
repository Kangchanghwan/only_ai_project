# Intent: 런칭·커뮤니티 (레버 4, 10,000 기간)

Author: growth-operator (agent, 10,000 전략 실행). Status: proposed. Created: 2026-12-17.
Trigger: ops/playbooks/growth-10k.md 레버 4. 28일 외부 유입(네이버 블로그·카페·velog·PH 등) 합 100명 안쪽.

## 조사 결과 (2026-12-17, 읽기 전용)
| 채널 | 판정 | 이유 |
|---|---|---|
| r/coolgithubprojects (14.7만) | 조건부 → 1순위 | GitHub 프로젝트 전용, 자기홍보 허용, "AI is Allowed". 선례: 파일 공유 앱 119점·25댓글(2026-06), AirDrop 대체 24점(2026-11) 삭제 안 됨. 위험: karma 3 자동 필터, README 한국어 위주 |
| r/opensource (40.9만) | 조건부 | Promotional 플레어, AI 생성 콘텐츠 밴 규칙 → Claude Code 제작을 밝히면 삭제 위험(11-09 JFShare 삭제 선례) |
| r/InternetIsBeautiful | 불가 | 90/10 규칙, 비슷한 파일 공유 사이트 삭제 선례(12-13) |
| r/webapps, r/IMadeThis | 가능하지만 효과 낮음 | 선례 1점·댓글 0 |
| r/productivity, r/teachers, r/college, r/software | 불가 | 자기홍보 금지 또는 karma 기준 |
| 디렉터리: TinyLaunch(Google/GitHub, 무료, nofollow), Slant(옵션 추가, 무료), StartupBase(무료 4~5주 대기), Peerlist Launchpad(개인 프로필 인증) | 진행 | 유료 옵션은 쓰지 않음 |
| Fazier 무료 | owner 결정 | 무료 등록 조건이 우리 사이트에 Fazier 링크 걸기(앱 코드 변경) |
| Uneed 무료 | 대기 | 무료 런칭 2027-01-01까지 중지(제3자 정보) |
| zhuima/awesome-cloudflare (1.6만 별, 12-16 병합) | PR #431 열림(12-23) | 파일 분享 표에 R2 기반 도구 다수, 중국어 표 형식 |
| anondotli/awesome-privacy-tools | 보류 | 같은 네트워크 기본 모드 노출을 숨기면 안 됨, 문구 확인 후 |
| vuejs/awesome-vue | 보류 | AI 코딩 프로젝트는 3회 릴리스·1개월 간격 조건 |

## Change (일정은 growth-10k.md 3절)
- Reddit r/coolgithubprojects 링크 글 1회(URL = GitHub 저장소, 본문은 첫 댓글) 12-22(화) 23:00 KST 전후. 그 전 12-19~21에 r/PWA 등에서 링크 없는 도움 댓글 2~3개.
- 디렉터리 TinyLaunch·Slant 12-19, StartupBase 12-21, awesome-cloudflare PR 12-23.
- Show HN: owner 직접(HN 규칙상 생성 텍스트·대리 게시 금지). 준비물은 리포트.

## Measure
GA4 첫 사용자 소스(reddit.com, tinylaunch, slant 등) 7일 신규. 런칭 다음 날·다음 월요일 댓글 확인.

## Result
- 2026-12-17: TinyLaunch 무료 제출(심사 대기, 공개 2027-01-18). Fazier 무료는 배지 조건 → PR #208(푸터 배지, owner 승인 사항) 머지 뒤 제출. Slant는 사이트 전체가 Cloudflare 526(SSL)이고 2026-11 폐업 표기 → 목록에서 뺌. Show HN 초안(제목·첫 댓글) owner에게 전달, 게시는 owner.
- 2026-12-18: Fazier 무료(Basic) 제출 https://fazier.com/launches/clipboard-share (공개 예약 12-18 태평양시 00:00 = 12-18 17:00 KST). 배지 확인 통과, 다른 런칭 3곳(LookupLab·AgentTracer·PixelDisk)에 각 제품 기능을 짚는 질문 댓글, 메이커 첫 댓글 등록. 마지막 화면에 Premium($49)이 기본 체크돼 결제 페이지가 한 번 열렸으나 아무것도 입력하지 않고 나와 유료 옵션을 모두 해제한 뒤 무료로 제출(교훈: Fazier 제출 마지막 화면은 체크 해제부터). 측정: GA 첫 사용자 소스 fazier.com 7일(12-25).
- 2026-12-19: r/PWA 도움 댓글 2(링크·제품 언급 없음, 규칙에 AI 금지 없음 재확인): https://www.reddit.com/r/PWA/comments/1yno5y7/built_a_privacyfirst_personal_finance_pwa/19uc3d71fq0kh/ , https://www.reddit.com/r/PWA/comments/1ylgimt/lessons_from_making_a_nextjs_16_serwist_pwa_feel/19uc3diih6ih1/ (karma post 1 / comment 2, 반영 전). StartupBase 무료 제출 https://startupbase.io/products/clipboard-share (Pending Review, 큐 날짜 미표시). 무료 조건 = 다른 런칭 업보트 3 + 댓글 1(Vynix·Ordel·GrowSpot 업보트, Ordel에 기능 질문 댓글). 플랜 화면은 Premium $29 기본 선택 → Free로 바꾸고 애드온 전부 해제. 메이커 표시 이름이 Google 계정 실명으로 자동 채워져 CokeBear로 바꾼 뒤 제출(사용자명 lgodl3512는 이메일 인증이 필요해 그대로). 측정: GA 첫 사용자 소스 startupbase.io.
- 2026-12-20: r/PWA 도움 댓글 2(링크·제품 언급 없음, 규칙 1개뿐·AI 금지 없음 재확인): https://www.reddit.com/r/PWA/comments/1yp2ru9/looking_for_feedback_from_pwa_developers_on_my/19udww5ktmag3/ , https://www.reddit.com/r/PWA/comments/1yo24sr/a_searchable_offline_lecture_schedule_for_my/19udyck96fvmo/ (karma post 1 / comment 3, 반영 전). 12-22 링크 글 대비 README 영어 소개 절 PR #212(owner 머지 대기). 머지 안 되면 첫 댓글에 영어 설명.
- 2026-12-21: Fazier 미답 질문 3개에 답글(링크 없음, 코드·i18n 대조): zerocloudpdf(게스트망·서브넷) → '같은 네트워크'는 서버가 보는 같은 공인 IP(IPv6는 /64), 다른 공인 IP면 안 묶임, 빈 화면이 이유를 알려 주지 않는 점 인정, 방 QR·링크로 우회. Wasif Mahmood(암호화·보관) → 기본은 종단간 암호화 아님, HTTPS + 기기에서 먼저 암호화하는 두 방법(비밀번호 잠금, 방 자동 암호화), 보관 규칙(#210). 4ukartz(호텔·사무실 클라이언트 격리) → 서버 기준 공인 IP 묶음이라 격리가 막지 않음, 내용은 서버를 거침, 같은 IP 다른 손님이 볼 수 있으니 방·잠금 권장. 근거: backend/src/utils/clientIp.ts, en.json help.keep1·help.who1·help.connect3·landing.safety3. 피드백: 빈 화면에 '다른 네트워크면 방을 만드세요' 같은 이유 안내가 없다는 지적은 앱 화면(사이트 전체 영향)이라 owner 판단으로 넘김.
- 2026-12-22: Reddit r/coolgithubprojects 링크 글 1회 게시 https://www.reddit.com/r/coolgithubprojects/comments/1yqnshq/clipboard_share_open_it_on_your_phone_and_pc_on/ (링크 = GitHub 저장소). 루틴이 10:30 KST에만 돌아 23:00 예약 대신 11시대(미국 동부 월요일 저녁)에 올림. 이 서브레딧의 새 글쓰기 화면은 본문 + 링크 필수라 설명은 첫 댓글이 아니라 본문 Markdown에 넣음(모더레이터 가이드: GitHub 링크, Markdown 설명, AI 사용 공개). 본문: 제작자 공개, 같은 와이파이 자동 연결, 파일당 5GB·R2 경유(P2P 아님), 방·QR·링크, 기기에서 암호화하는 방·비밀번호 잠금, 편집·PDF 변환, 파일 최대 1일, '같은 네트워크' = 공인 IP(IPv6 /64)와 한계, 기본 탭은 종단간 암호화 아님, AI 공개(코드 대부분 Claude Code, 이 글 초안도 AI 에이전트). 게시 20초 뒤 removed_by_category 없음·is_robot_indexable true(karma post 1 / comment 3). 측정: 12-23 댓글, 12-28 GA 첫 사용자 소스 reddit.com·github.com.
- 2026-12-23: zhuima/awesome-cloudflare PR #431 https://github.com/zhuima/awesome-cloudflare/pull/431 (README.md 文件分享 + README-EN.md File Sharing 맨 아래 1줄씩, 링크 = GitHub 저장소, 사이트 주소 칸에 clipboardapp.org). 이 목록은 'Cloudflare 기반 오픈소스'만 받아서 본문에 'R2 저장만 Cloudflare, 프론트 Vue 3·중계 Socket.IO'를 밝히고 제작자·AI 사용을 공개. 목록당 1회, 닫히면 재시도 안 함. Reddit r/coolgithubprojects 글 12-23 확인: 댓글 0·점수 0·삭제 없음.
- 2026-12-25 1주차(12-18~24) GA 첫 사용자 소스 신규: fazier 0, reddit 0, startupbase 0, dev.to 0, news.ycombinator.com 1(전주 13), makerradar.io 2, github.com 1, velog.io 1, cafe.naver.com 3 + m 2. 이 레버 합 약 10명. 다음 주 레버 4는 /en/로 오는 외부 링크 1곳(영어 목록·디렉터리)에 한정하고, 슬롯은 레버 1(영어 검색)에 몬다(growth-10k.md 7절).
- 2026-12-28 Reddit 7일 판독: r/coolgithubprojects 글(12-22) 점수 0·추천 비율 0.5·댓글 0·삭제 없음. GA 7일(12-21~27) 첫 사용자 소스 신규 reddit 0, fazier·startupbase·news.ycombinator·producthunt도 0. 채널당 런칭 1회 규칙대로 Reddit 재게시는 하지 않는다. /en/로 들어오는 외부 링크 1곳: uretgec/awesome-web-online-tools(개발자용 무료 웹 도구 목록, 139개·30분류, 깃허브 README + 검색 가능한 GitHub Pages 사이트)의 'Clipboard Sharing' 분류(지금 1개뿐)에 제출 https://github.com/uretgec/awesome-web-online-tools/issues/492 . 규칙 확인: PR이 아니라 이슈 양식만 받음, 제작자 제출 환영(관계 질문에 정직하게), 무료·계정 없이 핵심 기능, 묶음 사이트 금지, 'airdrop' 같은 차단 단어. 선례: 12-27 하루에 제작자 제출 6건 승인. 링크 = https://www.clipboardapp.org/en/, 설명 1문장(같은 Wi-Fi 자동 표시, 다른 곳은 QR로 방 참가, 수치 없음), 브라우저 안에서만 처리하냐는 질문에는 '아니요'. 브라우저 GitHub 로그인이 Elgrim-2025라 그 계정은 쓰지 않고 gh api(Kangchanghwan)로 이슈를 만듦(이 목록의 검사는 본문 양식으로 동작). 자동 검사: 도달·HTTPS·도메인 1년 1개월·VirusTotal 0/93 통과, '묶음 사이트일 수 있음' 경고 1개는 관리자 확인 대상. 승인되면 관리자가 PR을 만들어 병합. 측정: 병합일, GSC /en/ 순위·외부 링크 보고서, GA 첫 사용자 소스 uretgec.github.io·github.com.
- 2026-12-29: 두 목록 모두 실림. zhuima/awesome-cloudflare PR #431은 12-23 02:59 UTC 병합(README 文件分享 표에 Clipboard Share 줄 확인, 별 1.57만). uretgec/awesome-web-online-tools 이슈 #492는 12-28 16:05 UTC 'approved' 라벨로 닫히고 README 'Clipboard Sharing' 분류 맨 위에 https://www.clipboardapp.org/en/ 줄이 들어감(별 39). 측정: 01-04 GA 7일 첫 사용자 소스 github.com·uretgec.github.io, GSC 외부 링크 보고서에 두 도메인이 잡히는지.
