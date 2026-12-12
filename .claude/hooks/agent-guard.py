#!/usr/bin/env python3
"""서브에이전트별 쓰기 제한. settings.json PreToolUse 훅으로 실행된다(-p 실행에서도 동작).
agent_type이 없으면(메인 세션) 통과. 정책에 없는 에이전트도 통과."""
import json, os, re, sys

ROOT = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
MEM = ".claude/agent-memory/{a}/"
# 쓰기 허용 경로 (프로젝트 루트 기준 접두어). None = 제한 없음(아래 PROTECTED만 막음)
WRITE = {
    "pm":           [MEM],
    "designer":     [MEM, "tmp/design/"],
    "analyst":      [MEM, "tmp/analysis/"],
    "verifier":     [MEM, "tmp/verify/"],
    "security-ops": [MEM],
    "developer":    None,
}
# 누구도 못 고치는 파일 (대표·메인·개선 루틴 몫)
PROTECTED = [".claude/COMPANY.md", ".claude/DECISIONS.md", ".claude/agents/",
             ".claude/hooks/", ".claude/settings.json", ".claude/skills/", "intent/goal.md"]
# 읽기 전용 에이전트에게 막는 Bash 명령
BASH_DENY = re.compile(r"\b(git\s+(commit|push|merge|rebase|reset|checkout|switch|worktree)|gh\s+pr\s+(create|merge|close)|"
                       r"ssh\b|scp\b|docker\b|rm\s+-|sudo\b|npm\s+(install|publish)|curl\b[^|]*-X\s*(POST|PUT|DELETE|PATCH))")

def deny(msg):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
          "permissionDecision": "deny", "permissionDecisionReason": msg}}))
    sys.exit(0)

try:
    d = json.load(sys.stdin)
except Exception:
    deny("agent-guard: 입력을 읽지 못함")
agent = d.get("agent_type")
if not agent or agent not in WRITE:
    sys.exit(0)
tool, ti = d.get("tool_name", ""), d.get("tool_input") or {}

if tool == "Bash":
    if WRITE[agent] is not None and BASH_DENY.search(ti.get("command", "")):
        deny(f"agent-guard: {agent}는 읽기 전용이라 이 명령을 쓸 수 없다. 필요하면 '이의'나 '결정 요청'에 적어 돌려준다.")
    sys.exit(0)

path = ti.get("file_path") or ti.get("notebook_path") or ti.get("path")
if not path:
    sys.exit(0)
rel = os.path.relpath(os.path.abspath(os.path.join(ROOT, path)), ROOT)
if rel.startswith(".."):
    if rel.startswith("../") and "/tmp/" in os.path.abspath(path) and WRITE[agent] is None:
        sys.exit(0)  # developer의 /tmp worktree 작업 허용
    if WRITE[agent] is None:
        sys.exit(0)
    deny(f"agent-guard: {agent}는 프로젝트 밖에 쓸 수 없다: {path}")
for p in PROTECTED:
    if rel == p.rstrip("/") or rel.startswith(p):
        deny(f"agent-guard: {rel}은 보호 파일이다. 바꿀 내용은 '이의'에 적는다.")
allowed = WRITE[agent]
if allowed is None:
    sys.exit(0)
for p in allowed:
    if rel.startswith(p.format(a=agent)):
        sys.exit(0)
deny(f"agent-guard: {agent}가 쓸 수 있는 곳은 {', '.join(p.format(a=agent) for p in allowed)} 뿐이다 (시도: {rel}).")
