# OTEL 시연 스택

Claude Code 텔레메트리·명령감사를 **로컬 Grafana 대시보드**로 시각화하는 시연용 스택입니다.
IT 비전문가 이해관계자에게 "관리형 정책을 통해 사용량·비용·로그·명령이 수집된다"를 그래프로 보여줄 때 사용합니다.

```
Claude Code ──OTLP/HTTP(4318)──▶ OTEL Collector ─┬─▶ Prometheus(메트릭) ─┐
                                                  └─▶ Loki(로그·감사) ────┴─▶ Grafana(시각화)
```

> ⚠️ **시연 전용.** Grafana는 익명 Admin 접속으로 열려 있습니다. 운영 환경에 그대로 쓰지 마세요.

## 0. 준비물
- Docker / Docker Compose
- Node.js ≥ 18 (감사 훅 `audit-forward.mjs` 실행용)
- Claude Code

## 1. 스택 띄우기

```bash
cd demo/otel
docker compose up -d
```

| 서비스 | 주소 | 용도 |
|--------|------|------|
| Grafana | http://localhost:3000 | **대시보드** (로그인 불필요) |
| Prometheus | http://localhost:9090 | 메트릭 쿼리/디버그 |
| OTEL Collector | localhost:4318 | OTLP 수신(Claude Code가 전송) |
| Loki | http://localhost:3100 | 로그·감사 저장 |

흐름을 즉시 확인하려면:

```bash
docker compose logs -f otel-collector   # 수신되는 메트릭/로그 JSON 실시간 출력
```

**보존기간**(대시보드 조회 범위)은 환경변수로 조정합니다(기본 400d=13개월). `demo/otel/.env` 에 적거나 인라인으로:

```bash
CLOVI_PROM_RETENTION=90d CLOVI_LOKI_RETENTION=90d docker compose up -d
```

## 2. 텔레메트리 연결 — 두 가지 경로

> 🔑 **먼저 읽기:** 머신이 Anthropic Console **원격관리** 대상이면 로컬 `managed-settings.json` 이 **무시**됩니다(`policySettings=0`). 즉 경로 A(`policy install`)로는 텔레메트리가 흐르지 않습니다. 자신의 환경을 모르면 **경로 B(권장)** 를 쓰세요. 배경은 [docs/08](../../docs/08-telemetry-audit-governance.md).

### 경로 A — 관리형 정책 설치 (원격관리 대상이 아닐 때만)

```bash
cd ../../installer
node src/cli.mjs policy install --config ../demo/otel/company.config.demo.json
```

`company.config.demo.json` 의 `otelEndpoint`(`http://localhost:4318`) 가 설치된 `managed-settings.json` 의 OTEL env·감사 훅으로 렌더됩니다. 새 Claude Code 세션부터 메트릭·로그가 흐릅니다.

> `auditCommand` 는 이 머신 기준 절대경로입니다. 다른 머신이면 `company.config.demo.json` 에서 `audit-forward.mjs` 실제 경로로 바꾸세요.

### 경로 B — 런치 래퍼 (권장, 원격관리 환경에서도 동작)

OS 환경변수는 원격관리와 무관하게 항상 적용됩니다. `claude` 대신 래퍼로 실행하면 텔레메트리·감사 싱크·**host/user 라벨**까지 자동 주입됩니다(대시보드의 서버·사용자별 필터가 채워지는 이유).

```bash
# 데모 콜렉터(localhost:4318)가 래퍼 기본값이라 추가 설정 불필요
../../installer/bin/claude-clovi          # = claude + 텔레메트리/감사/라벨 자동
```

수동으로 셸 rc(`~/.zshrc` 등)에 직접 넣어도 됩니다:

```bash
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
export OTEL_METRIC_EXPORT_INTERVAL=10000
export CLOVI_AUDIT_OTLP_ENDPOINT=http://localhost:4318/v1/logs   # 감사 훅 싱크 (OTEL_ 접두어가 없어 래퍼의 env 격리에서 보존됨)
export OTEL_RESOURCE_ATTRIBUTES="system.user=$(whoami),host.name=$(hostname)"   # 서버·사용자별 필터용 라벨
```

> WSL에서도 `localhost:4318` 이 그대로 동작합니다(컨테이너 포트가 호스트에 매핑됨).

## 3. 명령 감사 켜기 (선택 — 감사 패널용)

대시보드의 **감사 섹션**(프롬프트·도구사용·실패·차단 등)은 감사 훅이 등록돼 있어야 채워집니다. 원격관리 환경에선 managed 훅이 무시되므로 **사용자 스코프 `~/.claude/settings.json`** 에 등록합니다(경로 A로 설치했고 원격관리가 아니면 이미 등록됨).

```jsonc
// ~/.claude/settings.json  — node 뒤 경로는 repo 의 policy/audit-forward.mjs 절대경로로
{
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /ABS/PATH/policy/audit-forward.mjs" }] }],
    "PreToolUse":  [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /ABS/PATH/policy/audit-forward.mjs" }] }],
    "PostToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /ABS/PATH/policy/audit-forward.mjs" }] }],
    "Stop":        [{ "hooks": [{ "type": "command", "command": "node /ABS/PATH/policy/audit-forward.mjs" }] }]
  }
}
```

- 감사 로그는 `~/.claude/clovi/command-audit.jsonl`(로컬)과 Loki(`CLOVI_AUDIT_OTLP_ENDPOINT`)로 동시 기록됩니다. 래퍼/경로 A가 이 env 를 세팅합니다.
- **위험 명령 차단** 데모를 같이 보려면 `PreToolUse` 에 `policy/guard.mjs` 도 추가하세요(`sudo`·`rm -rf`·`.env` 등 실행 전 차단).
- 비특권 사용자에서의 **변조 불가 강제**·데이터 거버넌스(프롬프트 마스킹·보존)는 [demo/nonroot-test](../nonroot-test/README.md) 와 [docs/08](../../docs/08-telemetry-audit-governance.md) 참조.

### 민감 정보 Slack 알림 (선택)

감사 로그에 키·비밀·개인정보가 감지되면 Slack 으로 알립니다(감지 범위는 [docs/08 §3.3](../../docs/08-telemetry-audit-governance.md)). Slack 에서 Incoming Webhook 을 만든 뒤 주소를 `demo/otel/.env` 에 적고 Grafana 를 다시 띄웁니다. `.env` 는 커밋하지 않습니다.

```bash
echo 'CLOVI_SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...' >> .env
docker compose up -d grafana
```

주소를 적지 않으면 알림 규칙은 동작하지만 전송만 실패합니다(Grafana 로그에 `Failed to send Slack message`).

## 4. 대시보드 보기

http://localhost:3000 → `clovi` 폴더 → **Claude Code — clovi 하네스 텔레메트리**

상단 `server`·`user` 드롭다운으로 서버·OS사용자별 필터(라벨이 있어야 채워짐 — §2 경로 B). 접이식 섹션:

| 섹션 | 내용 |
|---|---|
| 비용 | 총 비용·세션수·토큰, 사용자별/모델별 비용 추이 |
| 효율 | 토큰 사용 추이, 코드 변경 라인, 캐시 효율 |
| 채택 | 활성 사용자/세션, 도구 사용 분포 |
| 감사 | 프롬프트·도구사용 로그, 보안 레드플래그, 실패·차단 명령 |
| 신뢰성 | API 에러 추세, 모델별 호출 |

> 메트릭 이름의 단위 접미사(`_total` 등)는 Collector 버전마다 다를 수 있어 쿼리는 `{__name__=~"claude_code_token_usage.*"}` 형태의 정규식 매칭을 씁니다. 실제 수집된 이름은 Prometheus(9090)에서 확인하세요.

## 5. 정리

```bash
docker compose down       # 컨테이너만 내림(데이터 보존)
docker compose down -v    # 볼륨까지 삭제(초기화)
```

## 파일 구성

| 파일 | 역할 |
|------|------|
| `docker-compose.yml` | 4개 서비스 정의 + 보존기간 env(`CLOVI_*_RETENTION`) |
| `otel-collector.yaml` | OTLP 수신 → Prometheus/Loki/debug 분배 |
| `loki-config.yaml` | Loki 단일바이너리 설정(구조화 메타데이터·compactor 보존) |
| `prometheus.yml` | Collector(:8889) 스크랩 설정 |
| `grafana/provisioning/` | 데이터소스(Prometheus·Loki) + 대시보드 + 민감 정보 Slack 알림 자동 등록 |
| `grafana/dashboards/claude-code.json` | 시연 대시보드(접이식 5섹션) |
| `company.config.demo.json` | 경로 A용 정책 설정(otelEndpoint=localhost:4318) |
