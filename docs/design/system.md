# 디자인 토큰 (실서버 메인 공유 화면 기준, 2026-12-17)

근거 표기: [CSS]=`frontend/src/style.css` 줄, [샷]=`docs/design/shots/2026-12-17/` 스크린샷, [DM]=`DESIGN.md`.
화면 기본은 다크 테마(스크린샷이 다크). 라이트 값은 참고용.

## 색
| 토큰 | 다크 | 라이트 | 근거 |
|---|---|---|---|
| background | #0A1430 | #FFFFFF | [CSS] 44, 6 / [샷] 바탕 |
| surface | #0F1D40 | #FFFFFF | [CSS] 45, 7 / [샷] 메인 패널 |
| tint (입력 박스) | #13234A | #F1F5FA | [CSS] 69, 31 / [샷] 입력창 |
| bar-bg (탭 줄) | #18264A | #E9EEF8 | [CSS] 57, 19 |
| border | #24335A | #E1E5EC | [CSS] 49, 11 |
| text-primary | #EEF2F8 | #0B1F4D | [CSS] 47, 9 |
| text-secondary | #9AA8C4 | #5A6B8C | [CSS] 48, 10 |
| ink (프레임·보조 버튼 테두리) | #DCE4F2 | #0B1F4D | [CSS] 50, 12 |
| primary 코랄 (파일 선택·초대·링크 복사) | #FF7A5C | #FF6B4A | [CSS] 46, 8 |
| on-accent (코랄 버튼 글자) | #0A1430 | #FFFFFF | [CSS] 53, 15 |
| lock 보라 (잠그기) | #A78BFA | #7C5CC4 | [CSS] 74, 36 |
| 보내기 비활성 | #7B86A3 (스크린샷 눈측정, CSS 토큰 없음) | - | [샷] 추정 |
| 로고 배경 | #EF8566 (눈측정) | - | [샷] 추정 |

## 글꼴
- 본문·UI: Pretendard Variable → Pretendard → Plus Jakarta Sans → 시스템 [CSS] 143, [DM] Typography
- 제목 로고: Cabinet Grotesk 800 (Penpot 팀에는 800만 올라가 있음) [DM]
- 크기(화면 측정): 제목 22 / 카드 제목 16~18 / 본문·버튼 14~15 / 안내 12. 굵기 400·500·600·700·800. [샷] 측정, 제목 자간 -0.02em [CSS] 149

## 간격·모양
- 기준 8px: 2·4·8·16·24·32·48·64 [DM]
- 모서리 0px(각진 모양), 그림자 없음. 예외: 아바타 원형, 로고 약 8px 둥근 모서리(눈측정). [DM] Layout
- 테두리: 얇은 선 1px(border), 강조 프레임 2px(ink) [DM]. PC 본문 폭 832px, 가운데 정렬 [샷].
- 탭 줄 높이 약 45px, 버튼 높이 42~44px [샷].

## 확인하지 못한 것
- 라이트 테마 화면은 이번 범위 밖(스크린샷 없음).
- 보내기 비활성색, 로고색은 픽셀 눈측정이라 CSS 확인 필요.
