# clipshare

Terminal client for [Clipboard Share](https://www.clipboardapp.org/ways.html?ref=npm): send files and text between your Linux box and the web app, end-to-end encrypted. Also an MCP server, so AI assistants can use it. Zero dependencies, Node.js 18+.

한 줄 요약: 화면 없는 리눅스에서 Clipboard Share 방으로 파일·텍스트를 주고받는 CLI이며, `clipshare mcp` 로 AI 도구(MCP)와도 연결됩니다.

## Install and join

On the web invite screen, open the "Linux terminal" tab to get a number code, then:

```sh
npx clipboardapp join-code 1234-5678     # approve the join on the web
npm i -g clipboardapp                   # optional: install the `clipshare` command
```

## Main commands

```sh
clipshare send a.pdf b.zip            # send files (send - --name log.txt < log.txt for stdin)
clipshare text "hello"                # send text
clipshare ls                          # list files in the room
clipshare get 1 report.pdf -o ~/in    # download (--all for everything)
clipshare rooms | leave <room>
clipshare share|receive|sync <dir>    # folder sharing
clipshare mcp                         # MCP server over stdio
clipshare --help
```

`--room <name|id>` picks a room (optional when only one is saved), `--json` prints JSON. With no saved room, send/ls/get use the same-network room.

## MCP

Join a room first (`clipshare join-code ...`), then add the server.

Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "clipshare": { "command": "npx", "args": ["-y", "clipboardapp", "mcp"] } } }
```

Claude Code:

```sh
claude mcp add clipshare -- npx -y clipboardapp mcp
```

Tools: `send_file` (path, room), `send_text` (text, room), `list_files` (room), `get_file` (name or id, dest, room), `list_rooms`. If no room is saved, the tool replies with a hint to run `clipshare join-code` first. stdout carries JSON-RPC only; logs go to stderr.

## Security

Files and text are encrypted on your device with a room secret before upload. The room secret never leaves the participants' devices and is exchanged with PAKE (SPAKE2), so the server cannot read contents or file names. Anyone who can run commands as you can use your saved rooms (stored in `~/.config/clipshare/`, mode 600), and an MCP client can send files from your disk, so only connect assistants you trust.

License: MIT. Source: https://github.com/Kangchanghwan/only_ai_project (cli/).
