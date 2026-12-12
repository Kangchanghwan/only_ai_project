---
name: cs-dev
description: Clipboard Share 개발·배포 확정 지식. 구현, 테스트, PR, 배포 때 쓴다.
---
# 개발 확정 지식
- 작업은 `git worktree add -b <브랜치> /tmp/<이름> origin/master`. 로컬 체크아웃 브랜치는 건드리지 않는다. gh는 `/opt/homebrew/bin/gh`.
- 프론트 테스트는 `npx vitest run`(`npm test`는 watch). 백엔드는 `npm test`(Jest). UI 문구는 21개 언어 i18n 테스트 통과 필요.
- 커밋 메일: 43844779+Kangchanghwan@users.noreply.github.com
- 배포: 머지 → 백엔드면 `bash ~/.claude/skills/deploy-only-ai-project/scripts/deploy.sh master` → `ssh rsd "cd ~/workspace/changhwan/only_ai_project && git log --oneline -1"`이 머지 커밋과 같은지 → 프론트는 Vercel 자동 배포(commit status success, 최대 5분) → `curl -s https://api.clipboardapp.org/health` ok.
- 백엔드는 127.0.0.1:13001만 연다(Cloudflare Tunnel). 호스트 포트를 3001로 되돌리지 않는다.
- 파일은 항상 R2에 둔다(P2P는 확인용). 1MB 미만 직접, 큰 파일은 presigned, 100MB 초과 64MiB 멀티파트.
- 학교망은 `r2.cloudflarestorage.com` SNI를 끊는다. 업로드 실패 시 백엔드 프록시로 재시도하는 경로가 있다(`useFileManager.js`).
## 배운 것
(개선 루프가 근거와 함께 추가한다)
