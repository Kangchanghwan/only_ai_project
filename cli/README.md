# clipshare (터미널 클라이언트)

화면 없는 리눅스(SSH 서버)에서 Clipboard Share 의 **그룹 방**에 들어가 파일·텍스트를 보내고 받고, 폴더를 공유한다.
웹에서 만든 방과 같은 방이라, 웹 화면과 터미널이 이어진다. 파일은 웹과 똑같이 방 열쇠로 이 기기에서 잠그고(서버는 내용·이름을 모른다), 내용 지문 `h` 를 붙인다.

## 설치

```sh
curl -fsSL https://www.clipboardapp.org/cli/install.sh | sh
```

웹 그룹 방의 초대 화면 `리눅스 터미널` 탭이 보여 주는 한 줄을 치면 설치와 방 입장이 한 번에 된다 (코드는 일회용, 5분). 웹에서 `들이기`를 눌러야 들어간다:

```sh
curl -fsSL clipboardapp.org/c | sh -s 1704-2311
```

코드는 그림 코드와 같은 코드를 숫자(그림 하나당 00~23)로 적은 것이고, 방 비밀은 PAKE(SPAKE2)로만 오가 서버는 보지 못한다. 설치만 하려면 `| sh`, 이미 설치했다면 `clipshare join-code 1704-2311`.

Node.js 18 이상이 필요하다. `~/.local/bin/clipshare` 에 단일 파일(`clipshare.mjs`)을 받는다. 서버 기본값은 `https://api.clipboardapp.org`, 바꾸려면 `--server` 또는 `CLIPSHARE_SERVER`.

## 쓰기

```sh
clipshare join "https://www.clipboardapp.org/#/pv?r=…"   # 웹의 초대 링크(10분 유효)로 들어가기
clipshare join-code 1704-2311                             # 웹 초대 화면의 숫자 코드로 들어가기 (웹에서 들이기)
clipshare                                                 # 인자 없이: 방 상태와 다음에 칠 명령
clipshare create 우리방                                   # 새 그룹 방 + 초대 링크 + 터미널 QR
clipshare invite                                          # 새 초대 링크·QR
clipshare rooms | leave <방>

clipshare send a.pdf b.zip        clipshare send - --name log.txt < log.txt
clipshare text "붙여넣을 글"
# 저장된 방이 없으면 send/text/ls/get 은 같은 네트워크 방(--net)으로 자동 동작한다
clipshare ls                      clipshare get 1 report.pdf -o ~/받은파일    clipshare get --all

clipshare share ~/docs            # 폴더를 방에 공유(2초마다 변경 반영)
clipshare receive ~/inbox         # 방의 파일을 폴더 구조대로 받기
clipshare sync ~/docs             # 둘 다

clipshare service install --room 우리방 --sync ~/docs     # systemd 사용자 서비스
clipshare service list | status | logs | uninstall
```

방이 하나뿐이면 `--room` 을 생략할 수 있다(여럿이면 이름 또는 ID 로 지정). `--net` 은 같은 네트워크 방(보내기·목록·받기만). 전체 공유 방은 지원하지 않는다.
`ls`·`send`·`get` 은 `--json` 을 지원한다. 메시지는 `LC_ALL`/`LANG` 이 `ko` 로 시작하면 한국어, 아니면 영어.

## 저장과 보안

- `${XDG_CONFIG_HOME:-~/.config}/clipshare/` (디렉터리 700, 파일 600): `config.json`(기기 ID), `rooms.json`(방 비밀·장기 입장권), `state/`(폴더 공유·받기 기록).
- 방 비밀·입장권·삭제 키는 로그, 오류, `--json` 에 나오지 않는다. 초대 링크는 방 비밀을 담고 있으니(웹도 같다) 보여 주는 `create`/`invite` 출력에서만 나온다.
- 장기 입장권(30일)은 접속·재접속마다, 그리고 6시간마다 새로 받아 저장한다.
- 로그아웃 뒤에도 서비스를 돌리려면 한 번 `loginctl enable-linger $USER` 를 직접 실행한다(자동으로 하지 않는다).

## 폴더 규칙 (웹과 같다)

- `share`: 점으로 시작하는 파일·임시 파일 제외, 최대 1000개·깊이 8, 빈 폴더는 오류. 크기·수정 시각이 두 번 연속 같을 때 올린다. 방에 같은 지문이 다른 출처로 있거나 받기 경로 모양의 사본이면 올리지 않는다. 종료하면 `folder-unregister`.
- `receive`: 새·변경 파일을 폴더 구조대로 저장, 겹치면 `이름 (1).확장자`, 같은 이름·같은 내용이면 건너뜀, 원본이 지워져도 내 파일은 유지. 받는 중에는 임시 파일(`.xxxx.clipshare.part`)에 쓰고 끝나면 이름을 바꾼다.
- `sync`: 위 둘을 한 프로세스에서. 내 폴더가 올린 파일·내 폴더에 이미 있는 내용은 다시 받지 않는다.
- 터미널 보강: 같은 폴더·경로·이름의 새 버전은 내가 손대지 않은 파일이면 덮어쓰고(손댄 파일은 지키고 번호 복사본), 올린·받은 기록을 저장해 재시작해도 반복하지 않는다.

## 개발

```sh
cd frontend
npm run build:cli                 # dist/cli/clipshare.mjs, install.sh (npm run build 도 함께 만든다)
npm run test:cli                  # 단위 시험 (npx vitest run 에도 포함)
npm run e2e:cli                   # 통합 시험: 로컬 백엔드(가짜 R2)가 필요하다. cli/test/e2e.mjs 머리말 참고
```

웹과 같은 암호화·지문·폴더 로직은 `frontend/src` 의 모듈을 그대로 import 해서 번들한다(복사하지 않는다). 브라우저 전역이 필요 없는 부분만 분리해 두었다:
`services/lockedUploadCore.js`, `services/lockedStream.js`, `utils/identityName.js`, `utils/receivePath.js`, `utils/folderDedupe.js`.

## npm 패키지와 MCP

- `npx clipboardapp join-code 1234-5678` 처럼 npm 으로도 쓴다. 패키지는 `cd frontend && npm run build:cli` 가 `frontend/dist/npm/` 에 만든다(번들 + package.json + README + LICENSE, 의존성 0). 확인: `cd dist/npm && npm pack --dry-run`. 원본 템플릿은 `cli/npm/`. **publish 는 소유자 승인 뒤에만 한다.**
- `clipshare mcp` 는 표준 MCP(stdio, JSON-RPC 2.0) 서버다. 도구: `send_file`, `send_text`, `list_files`, `get_file`, `list_rooms`. 기존 명령(`--json`)을 그대로 불러 쓰고, 저장된 방이 없으면 `clipshare join-code` 를 먼저 하라는 안내를 결과로 돌려준다. stdout 은 JSON-RPC 전용, 로그는 stderr.
- Claude Desktop: `{"mcpServers":{"clipshare":{"command":"npx","args":["-y","clipboardapp","mcp"]}}}`
- Claude Code: `claude mcp add clipshare -- npx -y clipboardapp mcp`
- `cli/server.json` 은 공식 MCP 레지스트리용 초안이다(제출하지 않았다).
