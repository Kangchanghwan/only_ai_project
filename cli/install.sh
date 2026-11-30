#!/bin/sh
# clipshare 설치: curl -fsSL https://www.clipboardapp.org/cli/install.sh | sh
# ~/.local/bin/clipshare 로 받아 실행 권한을 줍니다. Node.js 18 이상이 필요합니다.
# Install clipshare to ~/.local/bin/clipshare (needs Node.js 18 or newer).
set -eu

BASE="${CLIPSHARE_BASE:-https://www.clipboardapp.org/cli}"
DEST_DIR="${CLIPSHARE_BIN_DIR:-$HOME/.local/bin}"
DEST="$DEST_DIR/clipshare"

case "${LC_ALL:-${LANG:-}}" in
  ko*) KO=1 ;;
  *) KO=0 ;;
esac
say() { if [ "$KO" = 1 ]; then printf '%s\n' "$1"; else printf '%s\n' "$2"; fi; }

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
say "시작: clipshare join \"<초대 링크>\"  또는  clipshare create" "Start with: clipshare join \"<invite link>\"  or  clipshare create"
