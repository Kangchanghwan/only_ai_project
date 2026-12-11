# frontend/src 구조 한 장

Vue 3 + Vite + Pinia + VueUse. 화면 모양은 PC·모바일이 다르고, 데이터·동작은 하나다.

## 폴더 규칙
| 폴더 | 들어가는 것 |
|---|---|
| `App.vue` | 레이아웃 고르기, 초기화, 최상위 시트 배치만 (처리 로직은 `composables/app`) |
| `layouts/` | 앱 틀: AppHeader, AppFooter, NotificationToast, LandingContent, 언어·테마 버튼 |
| `components/room/` | 방 화면: RoomScreen(컨테이너), RoomScreenView(화면), 방 아바타·범위 탭 |
| `components/devices/` | 기기·1:1 연결 조각: 아바타, 확인 그림, 그림 코드, 보낸 사람 라벨 |
| `components/items/` | 파일·텍스트 목록과 행, 받기/업로드 진행, 잠금 표시 |
| `components/sheets/` | 시트·모달 전부 (`*Sheet.vue`, `*Modal.vue`) |
| `components/mobile/` | 모바일 셸(탭, 하단 내비, 작성창, 선택 바). 상태는 store, 여기는 표시 |
| `components/common/`, `icons/` | 공통 조각(BaseSheet), 아이콘 |
| `composables/app/` | App 의 처리 구간 16개. `runAppSections(ctx)` 가 순서대로 실행 |
| `composables/{ui,room,devices,items}/` | 재사용 로직: 화면 보조, 방, 기기, 파일·텍스트 |
| `stores/` | Pinia 상태: overlay, lock, room, unread, items, devices, folder, app, roomView |
| `services/` | 소켓·R2·업로드·암호화 등 바깥과 말하는 코드 (CLI 도 가져다 쓴다) |
| `utils/` | 순수 함수 (CLI 도 가져다 쓴다: 이동·이름 변경 전에 `cli/` 확인) |
| `__baseline__/` | 구조 개편 전후 동작을 고정하는 기준선 시험 |

시험 파일은 대상 바로 옆에 둔다 (`Foo.vue` 옆 `Foo.test.js`, `Foo.group.test.js`).
`cli/` 가 `utils/`·`services/` 를 직접 import 하므로 그 두 폴더의 경로와 export 이름을 바꾸면 CLI 빌드가 깨진다.
안 쓰는 파일·export 는 `npx knip --production` 으로 확인한다 (`knip.json`).

## 상태 흐름
```
서버 ──socket──▶ services/socketService
                    │ 메시지 · 연결 · 방 변화 구독은 services/socketBridge.js 한 곳
                    ▼
                 stores/ (unread 세기 · items · devices · room · lock · folder)
                    ▼
        composables/app/* 가 ctx 에 처리 함수·상태를 모음 ──▶ stores/app (ctx)
                    ▼
        components/room/RoomScreen (컨테이너) ── 연결·기기·방 값을 stores/roomView 에 맞춤
                    ▼
        RoomScreenView ──▶ MobileShell / FileGallery … (표시 + 이벤트 emit)
                    ▲
                사용자 동작은 emit 으로 올라와 composables/app 의 처리 함수가 받는다
```
- 컴포넌트는 소켓을 직접 구독하지 않는다. 새 구독은 `socketBridge` 에 함수를 추가한다.
- 새 항목 세기 규칙: 텍스트 1, 파일은 `files.length`, 내 전송(socketId 일치)은 제외, 공유 탭을 열면 그 방 0.
- props 가 많아지는 값(연결·기기·방·1:1)은 props 로 내리지 않고 `stores/roomView` 에서 읽는다.

## 오버레이 스택 규칙 (`stores/overlay.js`)
- 시트·모달·선택 모드는 모두 `useOverlay`/`useEscapeClose` 로 스택에 올린다. history 와 popstate 는 이 store 만 만진다.
- 열 때 칸 하나를 `pushState` 로 쌓는다 (사용자가 누른 순간이어야 삼성 인터넷이 건너뛰지 않는다).
- 뒤로 가기(popstate)는 맨 위 오버레이 하나만 닫는다. `onBack` 이 `false` 를 돌려주면 닫기를 거부하고 칸을 다시 쌓는다.
- 코드로 닫아도 history 를 바로 건드리지 않는다. 같은 틱의 열기·닫기는 모아서 `스택 길이 - 남은 칸 수` 순변화만 적용한다.
  (닫기 1 + 열기 1 = 변화 없음, 칸 재사용). `back()`/`go(-n)` 이 끝나는 popstate 가 올 때까지 다음 정산을 미룬다.
- 새 시트는 `BaseSheet` 또는 `useOverlay` 만 쓰고 `history`·`popstate` 를 직접 쓰지 않는다.

## 임시 코드 (기한 있음, 지우지 말 것)
- `composables/items/useFolderShare.js`: 폴더 공유 이중 전송 (2026-12-17 이후 삭제)
- `components/sheets/FileEditSheet.vue`: `media_edit_*` 지표
