#!/bin/sh
# clipshare 설치: curl -fsSL https://www.clipboardapp.org/cli/install.sh | sh
# 설치 + 방 입장을 한 번에 (웹 초대 화면의 '리눅스 터미널' 코드):
#   curl -fsSL clipboardapp.org/c | sh -s 1704-2311
# ~/.local/bin/clipshare 로 받아 실행 권한을 줍니다. Node.js 18 이상이 필요합니다.
# Install clipshare to ~/.local/bin/clipshare (needs Node.js 18 or newer).
set -eu

# 첫 인자: 웹 초대 화면의 숫자 코드(8자리, 하이픈 선택). 있으면 설치 뒤 clipshare join-code 를 실행한다
CODE="${1:-}"

BASE="${CLIPSHARE_BASE:-https://www.clipboardapp.org/cli}"
DEST_DIR="${CLIPSHARE_BIN_DIR:-$HOME/.local/bin}"
DEST="$DEST_DIR/clipshare"

case "${LC_ALL:-${LANG:-}}" in
  ko*) KO=1 ;;
  *) KO=0 ;;
esac
say() { if [ "$KO" = 1 ]; then printf '%s\n' "$1"; else printf '%s\n' "$2"; fi; }

case "$CODE" in
  "" | [0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9] | [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) ;;
  *)
    say "코드는 숫자 8자리입니다 (예: 1704-2311). 웹 초대 화면의 명령을 그대로 붙여 넣으세요." \
        "The code is 8 digits (for example 1704-2311). Paste the command from the web invite screen as is." >&2
    exit 2
    ;;
esac

if ! command -v node >/dev/null 2>&1; then
  say "Node.js 가 없습니다. Node.js 18 이상을 먼저 설치하세요 (https://nodejs.org 또는 패키지 관리자: apt install nodejs / dnf install nodejs)." \
      "Node.js was not found. Install Node.js 18 or newer first (https://nodejs.org, or apt install nodejs / dnf install nodejs)." >&2
  exit 1
fi

MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$MAJOR" -lt 18 ] 2>/dev/null; then
  say "Node.js $(node -v) 는 너무 낮습니다. 18 이상이 필요합니다." "Node.js $(node -v) is too old. Version 18 or newer is required." >&2
  exit 1
fi

mkdir -p "$DEST_DIR"
TMP="$DEST.tmp.$$"
trap 'rm -f "$TMP"' EXIT
if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$BASE/clipshare.mjs" -o "$TMP"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "$TMP" "$BASE/clipshare.mjs"
else
  say "curl 또는 wget 이 필요합니다." "curl or wget is required." >&2
  exit 1
fi
chmod 755 "$TMP"
mv "$TMP" "$DEST"
trap - EXIT

say "설치했습니다: $DEST" "Installed: $DEST"
case ":$PATH:" in
  *":$DEST_DIR:"*) ;;
  *)
    say "PATH 에 $DEST_DIR 가 없습니다. 셸 설정(~/.bashrc 등)에 아래 줄을 추가하세요:" "$DEST_DIR is not in your PATH. Add this line to your shell profile (for example ~/.bashrc):"
    printf '  export PATH="%s:$PATH"\n' "$DEST_DIR"
    ;;
esac
if [ -n "$CODE" ]; then
  # 이 스크립트가 표준입력(파이프)으로 읽히는 중이라 자식이 표준입력을 먹으면 안 된다: 터미널이 있으면 /dev/tty, 없으면 /dev/null
  if (: </dev/tty) 2>/dev/null; then
    exec "$DEST" join-code "$CODE" </dev/tty
  else
    exec "$DEST" join-code "$CODE" </dev/null
  fi
fi
say "시작: clipshare join \"<초대 링크>\"  또는  clipshare create" "Start with: clipshare join \"<invite link>\"  or  clipshare create"
