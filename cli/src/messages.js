/**
 * 터미널 메시지 (한국어/영어). LC_ALL → LANG 순으로 보고 ko 로 시작하면 한국어, 아니면 영어.
 * 방 비밀·입장권·삭제 키는 어떤 메시지에도 넣지 않는다.
 */

const ko = {
  usage: `사용법: clipshare <명령> [옵션]

방
  join "<초대 링크>"           웹에서 만든 그룹 방 초대 링크로 들어갑니다
  join-code <코드>             웹 초대 화면의 '리눅스 터미널' 숫자 코드로 들어갑니다 (웹에서 허용)
  create [이름]                새 그룹 방을 만들고 초대 링크·QR 을 보여 줍니다
  invite [방]                  새 초대 링크·QR
  rooms                        저장된 그룹 방 목록
  leave <방>                   방에서 나가고 저장된 정보를 지웁니다

보내기·받기
  send <파일...>               파일 보내기 ('-' 면 표준입력, --name 으로 이름 지정)
  text "<문자열>"              텍스트 보내기 (문자열이 없으면 표준입력)
  ls                           방 파일 목록
  get <이름|번호...> [-o 폴더]  파일 받기 (--all 이면 전부)

폴더
  share <폴더>                 폴더를 방에 공유하고 바뀐 파일을 올립니다
  receive <폴더>               방의 파일을 폴더 구조대로 받아 저장합니다
  sync <폴더>                  share 와 receive 를 함께

상시 실행 (systemd 사용자 서비스)
  service install --room <방> (--share|--receive|--sync <폴더>) [--name <이름>] [--print]
  service list | status [이름] | logs [이름] | uninstall [이름]

AI 도구 연결
  mcp                          MCP(stdio) 서버로 실행 (Claude Desktop·Claude Code 등)

옵션
  --room, -r <이름|ID>   쓸 방 (저장된 방이 하나면 생략)
  --net                  같은 네트워크 방 (보내기·목록·받기만, 저장된 방이 없으면 자동)
  --server <주소>        서버 (기본 https://api.clipboardapp.org, 환경변수 CLIPSHARE_SERVER)
  --json                 JSON 으로 출력 (ls, send, get, rooms)
  --output, -o <폴더>    get 저장 폴더
  --help, --version`,
  unknownCommand: '알 수 없는 명령: {cmd}. clipshare --help 를 보세요.',
  usageError: '인자 오류: {msg}',
  noRooms: '저장된 그룹 방이 없습니다. clipshare join-code <코드> (웹 초대 화면), clipshare join "<초대 링크>" 또는 clipshare create 로 시작하세요.',
  needRoom: '방이 여러 개입니다. --room 으로 지정하세요:',
  roomNotFound: '그 방을 찾을 수 없습니다: {q}. 저장된 방:',
  roomAmbiguous: '여러 방에 맞습니다: {q}. 더 길게 쓰거나 ID 를 쓰세요:',
  roomLine: '  {id}  {name}',
  unnamedRoom: '(이름 없음)',
  inviteInvalid: '초대 링크 형식이 올바르지 않습니다.',
  joinAlready: '이미 들어가 있는 방입니다: {name}',
  joinOk: '들어갔습니다: {name}',
  joinFull: '방이 가득 찼습니다.',
  joinExpired: '초대가 만료됐거나 올바르지 않습니다. 새 초대 링크를 받으세요.',
  tooManyRooms: '방은 최대 10개까지 저장할 수 있습니다.',
  createOk: '그룹 방을 만들었습니다: {name}',
  createFailed: '방을 만들지 못했습니다 ({code}).',
  inviteHint: '초대 링크 (10분 동안 유효, 가진 사람은 누구나 들어올 수 있습니다):',
  inviteFailed: '초대 링크를 만들지 못했습니다.',
  leaveOk: '나갔습니다: {name}',
  roomsEmpty: '저장된 그룹 방이 없습니다.',
  connecting: '서버에 연결하는 중…',
  connectFailed: '서버에 연결하지 못했습니다: {msg}',
  connected: '연결됨 ({name})',
  reconnecting: '연결이 끊겼습니다. 다시 연결합니다…',
  reconnected: '다시 연결됐습니다.',
  ticketExpired: '방 "{name}" 의 입장권이 만료됐습니다. 새 초대 링크로 다시 join 하세요.',
  sendNothing: '보낼 파일을 지정하세요.',
  sendNotFile: '파일이 아닙니다 (폴더는 share 를 쓰세요): {path}',
  sendEmpty: '빈 파일은 보낼 수 없습니다: {path}',
  sendTooLarge: '파일이 너무 큽니다 (최대 5GB): {path}',
  sendOk: '보냈습니다: {name} ({size})',
  sendFailed: '보내지 못했습니다: {name} ({msg})',
  textEmpty: '보낼 텍스트가 없습니다.',
  textOk: '텍스트를 보냈습니다.',
  textRate: '너무 빠르게 보내고 있습니다. 잠시 뒤에 다시 하세요.',
  textFailed: '텍스트를 보내지 못했습니다.',
  lsEmpty: '방에 파일이 없습니다.',
  lsHeader: '번호  이름  크기  보낸 기기  시간',
  getNothing: '받을 파일을 지정하세요 (이름, 번호 또는 --all).',
  getNoMatch: '맞는 파일이 없습니다: {q}',
  getOk: '받았습니다: {path}',
  getFailed: '받지 못했습니다: {name} ({msg})',
  netUnsupported: '이 명령은 같은 네트워크 방(--net)을 지원하지 않습니다.',
  shareStart: '공유 시작: {dir} → {room} (파일 {count}개)',
  shareUp: '올림: {path}',
  shareSkip: '건너뜀(방에 같은 내용 있음): {path}',
  shareDel: '지움: {path}',
  shareFail: '올리지 못함: {path} ({msg})',
  shareTooMany: '파일이 {max}개를 넘습니다. 더 작은 폴더를 공유하세요.',
  shareEmpty: '공유할 파일이 없는 폴더입니다.',
  shareBadRoot: '이 폴더 이름은 공유할 수 없습니다.',
  shareNotDir: '폴더가 아닙니다: {path}',
  shareStop: '공유를 끝냅니다.',
  recvStart: '받기 시작: {room} → {dir}',
  recvOk: '저장: {path}',
  recvSame: '이미 같은 파일이 있어 건너뜀: {path}',
  recvFail: '받지 못함: {path} ({msg})',
  lockedOut: '방 열쇠가 맞지 않습니다.',
  serviceNoSystemctl: 'systemctl 을 찾을 수 없습니다. systemd 사용자 서비스를 쓸 수 없는 환경입니다.',
  serviceNeedMode: '--share, --receive, --sync 중 하나로 폴더를 지정하세요.',
  serviceOneMode: '--share, --receive, --sync 는 하나만 쓸 수 있습니다.',
  serviceBadName: '서비스 이름은 영문자·숫자·._- 만 40자까지 쓸 수 있습니다.',
  serviceWrote: '서비스 파일을 만들었습니다: {file}',
  serviceLinger: '로그아웃 뒤에도 계속 돌리려면 한 번 실행하세요: loginctl enable-linger $USER',
  serviceNone: '설치된 clipshare 서비스가 없습니다.',
  serviceNeedName: '서비스가 여러 개입니다. 이름을 지정하세요:',
  serviceRemoved: '서비스를 지웠습니다: {name}',
  serviceFail: '명령이 실패했습니다: {cmd}',
  apiError: '서버 오류 ({status}): {msg}',
  fileChanged: '보내는 동안 파일이 바뀌었습니다.',
  progress: '{name} {pct}%',
  codeInvalid: '코드는 웹이 보여 주는 숫자 8자리입니다 (예: 1704-2311). 두 자리씩 00~23 입니다.',
  codeWaiting: '코드가 맞습니다. 웹 화면에서 "들이기"를 눌러 주세요 (60초 안에)…',
  codeWrong: '코드가 맞지 않습니다. 웹 화면의 코드를 다시 확인하세요.',
  codeWrongWarn: '코드가 맞지 않습니다. 여러 번 틀리면 잠시 막힙니다. 웹 화면의 코드를 다시 확인하세요.',
  codeNotFound: '그 코드를 가진 방을 찾지 못했습니다. 만료됐을 수 있습니다. 웹 초대 화면에서 새 코드로 다시 하세요.',
  codeNotFoundWarn: '그 코드를 가진 방을 찾지 못했습니다. 여러 번 틀리면 잠시 막힙니다. 웹 초대 화면의 코드를 확인하세요.',
  codeWait: '시도가 너무 많습니다. {sec}초 뒤에 다시 하세요.',
  codeDeclined: '웹에서 거절했습니다.',
  codeTimeout: '시간이 지났습니다. 웹 초대 화면에서 새 코드로 다시 하세요.',
  codeBusy: '지금은 연결하지 못했습니다. 잠시 뒤에 다시 하세요.',
  codeBad: '받은 방 정보가 올바르지 않습니다. 웹 초대 화면에서 새 코드로 다시 하세요.',
  netAuto: '저장된 방이 없어 같은 네트워크 방을 씁니다. 다른 네트워크면 웹 초대 화면의 명령으로 연결하세요 (clipshare join-code <코드>).',
  startNoRoom: '방: 저장된 방이 없습니다 (같은 네트워크 방으로 보내고 받을 수 있습니다).',
  startRooms: '방: {n}개 저장됨',
  startNext: '다음에 칠 명령:',
  startCodePlaceholder: '코드',
  startFilePlaceholder: '파일',
  startDirPlaceholder: '폴더',
  startJoinCode: '웹 초대 화면의 코드로 방에 들어갑니다',
  startSend: '파일 보내기',
  startLs: '받을 파일 목록 보기',
  startSync: '폴더를 방과 맞추기',
  startHelp: '전체 명령: clipshare --help'
}

const en = {
  usage: `Usage: clipshare <command> [options]

Rooms
  join "<invite link>"         Join a group room from a web invite link
  join-code <code>             Join with the number code on the web invite screen's Linux terminal tab (approve on the web)
  create [name]                Create a group room and show the invite link and QR
  invite [room]                New invite link and QR
  rooms                        List saved group rooms
  leave <room>                 Leave a room and delete its saved data

Send and receive
  send <files...>              Send files ('-' reads stdin, --name sets its name)
  text "<string>"              Send text (reads stdin when no string is given)
  ls                           List files in the room
  get <name|number...> [-o dir]  Download files (--all for everything)

Folders
  share <dir>                  Share a folder to the room and upload changes
  receive <dir>                Save the room's files into a folder, keeping structure
  sync <dir>                   share and receive together

Always on (systemd user service)
  service install --room <room> (--share|--receive|--sync <dir>) [--name <name>] [--print]
  service list | status [name] | logs [name] | uninstall [name]

AI tools
  mcp                          Run as an MCP (stdio) server for Claude Desktop, Claude Code, etc.

Options
  --room, -r <name|id>   Room to use (optional when only one is saved)
  --net                  Same-network room (send, text, ls, get only; automatic when no room is saved)
  --server <url>         Server (default https://api.clipboardapp.org, env CLIPSHARE_SERVER)
  --json                 JSON output (ls, send, get, rooms)
  --output, -o <dir>     Folder for get
  --help, --version`,
  unknownCommand: 'Unknown command: {cmd}. See clipshare --help.',
  usageError: 'Bad arguments: {msg}',
  noRooms: 'No saved group rooms. Start with clipshare join-code <code> (web invite screen), clipshare join "<invite link>" or clipshare create.',
  needRoom: 'More than one room is saved. Pick one with --room:',
  roomNotFound: 'No such room: {q}. Saved rooms:',
  roomAmbiguous: 'More than one room matches: {q}. Use a longer prefix or the ID:',
  roomLine: '  {id}  {name}',
  unnamedRoom: '(unnamed)',
  inviteInvalid: 'The invite link is not valid.',
  joinAlready: 'Already in this room: {name}',
  joinOk: 'Joined: {name}',
  joinFull: 'The room is full.',
  joinExpired: 'The invite has expired or is not valid. Get a new invite link.',
  tooManyRooms: 'You can save up to 10 rooms.',
  createOk: 'Created group room: {name}',
  createFailed: 'Could not create the room ({code}).',
  inviteHint: 'Invite link (valid for 10 minutes; anyone who has it can join):',
  inviteFailed: 'Could not create an invite link.',
  leaveOk: 'Left: {name}',
  roomsEmpty: 'No saved group rooms.',
  connecting: 'Connecting to the server…',
  connectFailed: 'Could not connect to the server: {msg}',
  connected: 'Connected ({name})',
  reconnecting: 'Connection lost. Reconnecting…',
  reconnected: 'Reconnected.',
  ticketExpired: 'The ticket for room "{name}" has expired. Join again with a new invite link.',
  sendNothing: 'Give at least one file to send.',
  sendNotFile: 'Not a file (use share for folders): {path}',
  sendEmpty: 'Cannot send an empty file: {path}',
  sendTooLarge: 'File is too large (max 5GB): {path}',
  sendOk: 'Sent: {name} ({size})',
  sendFailed: 'Could not send: {name} ({msg})',
  textEmpty: 'Nothing to send.',
  textOk: 'Text sent.',
  textRate: 'Sending too fast. Try again in a moment.',
  textFailed: 'Could not send the text.',
  lsEmpty: 'No files in the room.',
  lsHeader: 'No.  Name  Size  From  Time',
  getNothing: 'Say what to download (a name, a number, or --all).',
  getNoMatch: 'No matching file: {q}',
  getOk: 'Saved: {path}',
  getFailed: 'Could not download: {name} ({msg})',
  netUnsupported: 'This command does not support same-network rooms (--net).',
  shareStart: 'Sharing: {dir} → {room} ({count} files)',
  shareUp: 'Uploaded: {path}',
  shareSkip: 'Skipped (room already has the same content): {path}',
  shareDel: 'Deleted: {path}',
  shareFail: 'Upload failed: {path} ({msg})',
  shareTooMany: 'More than {max} files. Share a smaller folder.',
  shareEmpty: 'There are no files to share in this folder.',
  shareBadRoot: 'This folder name cannot be shared.',
  shareNotDir: 'Not a folder: {path}',
  shareStop: 'Stopping the share.',
  recvStart: 'Receiving: {room} → {dir}',
  recvOk: 'Saved: {path}',
  recvSame: 'Same file already there, skipped: {path}',
  recvFail: 'Could not receive: {path} ({msg})',
  lockedOut: 'The room key does not match.',
  serviceNoSystemctl: 'systemctl was not found. systemd user services are not available here.',
  serviceNeedMode: 'Give a folder with one of --share, --receive, --sync.',
  serviceOneMode: 'Use only one of --share, --receive, --sync.',
  serviceBadName: 'A service name may use letters, digits and ._- only, up to 40 characters.',
  serviceWrote: 'Wrote the service file: {file}',
  serviceLinger: 'To keep it running after you log out, run once: loginctl enable-linger $USER',
  serviceNone: 'No clipshare services are installed.',
  serviceNeedName: 'More than one service is installed. Give a name:',
  serviceRemoved: 'Removed the service: {name}',
  serviceFail: 'Command failed: {cmd}',
  apiError: 'Server error ({status}): {msg}',
  fileChanged: 'The file changed while it was being sent.',
  progress: '{name} {pct}%',
  codeInvalid: 'The code is the 8 digits the web shows (for example 1704-2311). Each pair is 00 to 23.',
  codeWaiting: 'The code is right. Press "Let in" on the web screen (within 60 seconds)…',
  codeWrong: 'That code is not right. Check the code on the web screen.',
  codeWrongWarn: 'That code is not right. Too many wrong tries will block you for a while. Check the code on the web screen.',
  codeNotFound: 'No room has that code. It may have expired. Try again with a new code on the web invite screen.',
  codeNotFoundWarn: 'No room has that code. Too many wrong tries will block you for a while. Check the code on the web invite screen.',
  codeWait: 'Too many tries. Try again in {sec} seconds.',
  codeDeclined: 'It was declined on the web.',
  codeTimeout: 'Time ran out. Try again with a new code on the web invite screen.',
  codeBusy: 'Could not connect right now. Try again in a moment.',
  codeBad: 'The room information received is not valid. Try again with a new code on the web invite screen.',
  netAuto: 'No saved room, so using the same-network room. For another network, connect with the command on the web invite screen (clipshare join-code <code>).',
  startNoRoom: 'Rooms: none saved (you can still send and receive in the same-network room).',
  startRooms: 'Rooms: {n} saved',
  startNext: 'Commands to try next:',
  startCodePlaceholder: 'code',
  startFilePlaceholder: 'file',
  startDirPlaceholder: 'folder',
  startJoinCode: 'join a room with the code on the web invite screen',
  startSend: 'send a file',
  startLs: 'list files to receive',
  startSync: 'keep a folder in sync with the room',
  startHelp: 'All commands: clipshare --help'
}

export const DICTS = { ko, en }

/** LC_ALL → LANG 순. ko 로 시작하면 'ko', 아니면 'en' */
export function detectLang(env = process.env) {
  const v = env.LC_ALL || env.LANG || ''
  return /^ko/i.test(v) ? 'ko' : 'en'
}

/** @returns {(key:string, params?:Record<string,string|number>) => string} */
export function makeT(lang = detectLang()) {
  const dict = DICTS[lang] || DICTS.en
  return (key, params = {}) => {
    const raw = dict[key] ?? DICTS.en[key] ?? key
    return raw.replace(/\{(\w+)\}/g, (_, k) => (params[k] === undefined ? `{${k}}` : String(params[k])))
  }
}
