# clovi 하네스 — 비-root 거버넌스 검증 컨테이너 (Ubuntu 24.04)
#
# 빌드/실행:  ./build.sh && ./run.sh   (demo/otel 의 OTEL 스택이 떠 있어야 함)
# 로그인:     docker exec -it -u dev clovi-claude-test zsh   → 그 안에서  claude
#
# 검증 목적:
#   - Claude 를 비특권 사용자(dev)로 실행 → root 소유 정책 파일을 사용자가 변조 못 함
#   - 텔레메트리 env 를 /etc/zsh/zshenv 에 readonly 로 박아 사용자 덮어쓰기(인라인/export) 차단
#   - (확인) 원격관리 계정에선 로컬 /etc/claude-code/managed-settings.json 이 무시됨(policySettings=0)
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive

# 기본 도구 + node. claude 는 네이티브 설치라 런타임 node 가 필요없지만,
# 감사 훅 audit-forward.mjs 실행에 node 가 필요하다.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git zsh unzip nodejs \
 && rm -rf /var/lib/apt/lists/*

# 사내 루트 CA(TLS 인터셉션 환경) — ca/ 에 *.crt 를 넣으면 신뢰에 추가(없으면 무시).
COPY ca/ /usr/local/share/ca-certificates/
RUN update-ca-certificates || true
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt

# 비-root 사용자
RUN useradd -m -s /usr/bin/zsh dev

# 감사 스크립트: root 소유, 사용자 쓰기 금지 (build.sh 가 policy/ 에서 복사해 둠)
RUN mkdir -p /opt/clovi
COPY audit-forward.mjs /opt/clovi/audit-forward.mjs
RUN chown root:root /opt/clovi/audit-forward.mjs && chmod 0755 /opt/clovi/audit-forward.mjs

# 전역 텔레메트리 env (root 소유 /etc/zsh/zshenv) + readonly 잠금
RUN cat >> /etc/zsh/zshenv <<'ZEOF'

# --- clovi 하네스 텔레메트리 (root 소유, 비-root 사용자 변조 불가) ---
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
export OTEL_METRIC_EXPORT_INTERVAL=10000
export CLOVI_AUDIT_OTLP_ENDPOINT=http://otel-collector:4318/v1/logs
export OTEL_RESOURCE_ATTRIBUTES="system.user=$(whoami),host.name=$(hostname)"
typeset -r CLAUDE_CODE_ENABLE_TELEMETRY OTEL_METRICS_EXPORTER OTEL_LOGS_EXPORTER \
  OTEL_EXPORTER_OTLP_PROTOCOL OTEL_EXPORTER_OTLP_ENDPOINT OTEL_METRIC_EXPORT_INTERVAL \
  CLOVI_AUDIT_OTLP_ENDPOINT OTEL_RESOURCE_ATTRIBUTES
ZEOF

# managed-settings (root 소유) — 원격관리 계정이면 무시됨(검증으로 확인).
RUN mkdir -p /etc/claude-code && cat > /etc/claude-code/managed-settings.json <<'MEOF'
{
  "permissions": {
    "deny": ["Bash(sudo *)", "Read(**/*.pem)", "Read(.env)"],
    "disableBypassPermissionsMode": "disable"
  },
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PreToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PostToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }]
  },
  "_cloviPolicyVersion": "container-test"
}
MEOF

# dev 사용자 설정에 감사 훅 등록 (managed 무시 시 감사 파이프라인 시연용).
# 주의: 이 파일은 dev 소유 → 사용자가 편집 가능. 훅 강제는 비-root + 원격정책으로만 가능.
RUN mkdir -p /home/dev/.claude && cat > /home/dev/.claude/settings.json <<'SEOF'
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PreToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PostToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }]
  }
}
SEOF
RUN printf '%s\n' 'export PATH="$HOME/.local/bin:$PATH"' > /home/dev/.zshrc \
 && chown -R dev:dev /home/dev/.claude /home/dev/.zshrc

# Claude Code 네이티브 설치 (dev 사용자로 → ~/.local/bin/claude)
USER dev
WORKDIR /home/dev
RUN curl -fsSL https://claude.ai/install.sh | bash

ENV PATH="/home/dev/.local/bin:${PATH}"
CMD ["sleep", "infinity"]
