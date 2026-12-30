#!/usr/bin/env bash
# 백엔드 배포. 배포할 이미지로 SBOM을 만들고, 검사한 그 이미지를 그대로 운영에 올린다.
#   check   : 커밋된 코드로 후보 이미지를 만들고 SBOM을 새로 쓴 뒤 취약점을 보여 준다 (운영은 그대로)
#   release : SBOM에 적힌 이미지를 운영에 올린다. /health가 안 뜨면 직전 이미지로 되돌린다
#   rollback: 직전 이미지로 되돌린다
# 필요: ssh 별칭 rsd, trivy (https://github.com/aquasecurity/trivy/releases 공식 배포본)
set -euo pipefail
HOST=${HOST:-rsd}
TRIVY=${TRIVY:-trivy}
IMAGE=only_ai_project-backend
APP_DIR=workspace/changhwan/only_ai_project
SBOM=ops/sbom/backend.cdx.json
cd "$(git rev-parse --show-toplevel)"

up() { # $1 = 올릴 태그
  ssh "$HOST" "set -e; docker tag $IMAGE:$1 $IMAGE:latest; cd $APP_DIR; docker compose up -d --no-build backend
    for i in \$(seq 1 30); do [ \"\$(docker inspect -f '{{.State.Health.Status}}' backend-app)\" = healthy ] && exit 0; sleep 2; done; exit 1"
}

case "${1:-}" in
check)
  tar=$(mktemp); trap 'rm -f "$tar"' EXIT
  git archive HEAD | ssh "$HOST" "docker build -q --target production -t $IMAGE:cand -"
  id=$(ssh "$HOST" "docker inspect -f '{{.Id}}' $IMAGE:cand")
  ssh "$HOST" "docker save $IMAGE:cand" > "$tar"
  "$TRIVY" image --quiet --input "$tar" --format cyclonedx --output "$SBOM"
  # 공개 저장소에 올라가므로 로컬 경로를 지우고, 어떤 이미지의 목록인지 적는다
  python3 - "$SBOM" "$id" <<'PY'
import json, sys
path, image_id = sys.argv[1:]
d = json.load(open(path))
c = d['metadata']['component']
c['name'] = 'only_ai_project-backend'
c['version'] = image_id
json.dump(d, open(path, 'w'), ensure_ascii=False, indent=2)
PY
  "$TRIVY" sbom --quiet --scanners vuln "$SBOM"
  ;;
release)
  want=$(python3 -c "import json;print(json.load(open('$SBOM'))['metadata']['component']['version'])")
  have=$(ssh "$HOST" "docker inspect -f '{{.Id}}' $IMAGE:cand")
  [ "$want" = "$have" ] || { echo "SBOM과 후보 이미지가 다르다. check부터 다시 한다."; exit 1; }
  ssh "$HOST" "docker tag \$(docker inspect -f '{{.Image}}' backend-app) $IMAGE:prev"
  if up cand; then echo "배포 완료: $want"; echo "이어서 운영 고정 시험: (cd frontend && npm run smoke) 또는 Actions → smoke → Run workflow"; else echo "상태 확인 실패, 직전 이미지로 되돌린다"; up prev; exit 1; fi
  ;;
rollback) up prev && echo "직전 이미지로 되돌림" ;;
*) echo "사용: $0 check|release|rollback"; exit 2 ;;
esac
