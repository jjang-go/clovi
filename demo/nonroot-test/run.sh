#!/usr/bin/env bash
# 비-root 검증 컨테이너 기동 (demo/otel 스택의 otel_default 네트워크에 연결).
set -euo pipefail
docker rm -f clovi-claude-test 2>/dev/null || true
docker run -d --name clovi-claude-test --network otel_default clovi-claude-test:24.04
echo "컨테이너 기동됨."
echo "로그인:  docker exec -it -u dev clovi-claude-test zsh   → 그 안에서  claude"
