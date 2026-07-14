#!/usr/bin/env bash
# clovi 비-root 검증 컨테이너 빌드.
# 감사 스크립트는 단일 출처(policy/audit-forward.mjs)를 빌드 컨텍스트로 복사해 사용한다.
set -euo pipefail
cd "$(dirname "$0")"

cp ../../policy/audit-forward.mjs ./audit-forward.mjs

if ! ls ca/*.crt >/dev/null 2>&1; then
  echo "참고: 사내 TLS 인터셉션 환경이면 사내 루트 CA(*.crt)를 ./ca/ 에 넣고 다시 빌드하세요."
fi

docker build -t clovi-claude-test:24.04 .
echo "완료. 실행:  ./run.sh"
