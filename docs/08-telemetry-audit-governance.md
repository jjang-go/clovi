# 08 · 텔레메트리·감사·거버넌스 (실측 운영 노트)

> 2026-06-22 실측으로 확인·구축한 내용. 01~07(설치·MDM 배포)과 달리, **원격관리 조직 환경에서 실제로 무엇이 동작했고 무엇이 안 됐는지**를 정리한다.
> 핵심 검증 환경: `demo/otel`(OTEL 스택) + `demo/nonroot-test`(비-root 거버넌스 컨테이너).

## 0. TL;DR

- **원격관리 조직(Anthropic Console 관리)에선 로컬 `/etc/claude-code/managed-settings.json` 이 무시된다.** → 03/07 문서의 "로컬 managed 파일 배포" 전제가 이 환경에선 무력.
- **텔레메트리·감사 env** 는 root 소유 `/etc/zsh/zshenv` 에 `typeset -r` 로 박는다(사용자 변조 방지). `~/.zshenv`(사용자 소유)는 비권장.
- **대시보드 서버/사용자 필터** 가 동작하려면 `OTEL_RESOURCE_ATTRIBUTES="system.user=$(whoami),host.name=$(hostname)"` 필요(2.1.185가 해당 속성을 자동 emit 안 함).
- **명령·상호작용 감사**: `policy/audit-forward.mjs` 가 프롬프트·도구행위·응답메타·실패·차단을 기록.
- **위험 명령 차단**: `permissions.deny` + PreToolUse 가드 훅.
- **우회 불가 강제**의 전제: 비-root 실행 + root 소유 스크립트 + (deny·훅 등록을) 사용자가 못 고치는 레이어(원격 Console 정책).

---

## 1. 결정적 발견 — 원격관리 조직에선 로컬 managed-settings 가 무시된다

검증에 쓴 조직은 Anthropic Console 원격관리 정책을 받는다. 그 결과:

- `policySettings`(=managed 슬롯)는 **원격 정책으로 채워지고**, 로컬 `/etc/claude-code/managed-settings.json` 의 `env`·`hooks`·`permissions` 는 **적용되지 않는다**.
- 증거: `~/.claude/debug/*.txt` 에서
  - `Replacing all deny rules for destination 'policySettings' with 0 rule(s)`
  - `[3P telemetry] isTelemetryEnabled=false (CLAUDE_CODE_ENABLE_TELEMETRY=undefined)`
  - `Remote managed settings loaded` / `Remote settings: Using cached settings (304)`
  - `~/.claude/remote-settings.json`, `~/.claude/policy-limits.json`(조직 제한) 존재.
- 파일 내용 자체는 정상(같은 파일을 `claude -p --settings <file>` 로 주입하면 텔레메트리가 켜짐).

**진단 방법**
```bash
# 1) 세션에 텔레메트리 env 가 들어왔는지
printenv | grep -E 'OTEL|CLAUDE_CODE_ENABLE_TELEMETRY|CLOVI_AUDIT'
# 2) Claude 가 managed 를 어떻게 처리했는지 (디버그 로그)
ls -t ~/.claude/debug/*.txt | head -1 | xargs grep -E "policySettings|isTelemetryEnabled|managed"
```

**함의**: 전사 강제(텔레메트리·감사·권한)는 (a) 조직 **원격 Console 정책**, 또는 (b) **OS 레벨**(아래 §2) 로 가야 한다. 로컬 managed 파일은 원격관리가 아닌 머신에서만 유효.

---

## 2. 텔레메트리 전달 (동작하는 방식)

### 2.1 env 를 root 소유 전역 파일에 고정

`/etc/zsh/zshenv`(root 소유, 모든 zsh 호출이 가장 먼저 source)에 추가:

```sh
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_LOGS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318      # 컨테이너면 http://otel-collector:4318
export OTEL_METRIC_EXPORT_INTERVAL=10000
export CLOVI_AUDIT_OTLP_ENDPOINT=http://localhost:4318/v1/logs
# 대시보드 서버/사용자 라벨 (2.1.185 회귀 보완 — §2.2)
export OTEL_RESOURCE_ATTRIBUTES="system.user=$(whoami),host.name=$(hostname)"
# 사용자 덮어쓰기 차단 (인라인/export/unset 시 read-only 에러)
typeset -r CLAUDE_CODE_ENABLE_TELEMETRY OTEL_METRICS_EXPORTER OTEL_LOGS_EXPORTER \
  OTEL_EXPORTER_OTLP_PROTOCOL OTEL_EXPORTER_OTLP_ENDPOINT OTEL_METRIC_EXPORT_INTERVAL \
  CLOVI_AUDIT_OTLP_ENDPOINT OTEL_RESOURCE_ATTRIBUTES
```

주의:
- `~/.zshenv`(사용자 소유)는 사용자가 고칠 수 있어 거버넌스용으론 부적합. root 소유 `/etc/zsh/zshenv` 사용.
- env 는 **프로세스 시작 시 1회** 로드 → 적용하려면 IDE/터미널 **재시작** 필요.
- `typeset -r` 는 zsh 의 읽기 전용(readonly) 선언 — 같은 zsh 세션 안의 `export`·`unset`·재할당을 막는다. 단 **같은 셸 계열** 안에서만이라, 다른 셸(bash 직접 실행)·`env -i`·`zsh --no-globalrcs` 우회는 못 막음 → 완전 강제는 §5.
- 같은 `/etc/zsh/zshenv` 채널로 **공유 인증 토큰**(신규 사용자 무로그인)도 주입한다 → [09 · 공유 인증](09-shared-auth.md).

### 2.2 2.1.185 라벨 회귀

Claude Code 2.1.185 는 `host.name`·`system.user` 리소스 속성을 **자동 emit 하지 않는다**. 대시보드의 `서버(host_name)`·`사용자(system_user)` 필터가 빈 결과가 되므로 위 `OTEL_RESOURCE_ATTRIBUTES` 로 재주입한다.

### 2.3 검증
```bash
# 새 세션 메트릭이 라벨 달고 Collector 에 도달하는지
curl -s localhost:8889/metrics | grep '^claude_code_session_count' | grep -o 'host_name="[^"]*"\|system_user="[^"]*"'
```

---

## 3. 명령·상호작용 감사 — `policy/audit-forward.mjs`

훅 이벤트별 기록(`service.name=claude-code-audit` 로 Loki 전송 + 로컬 `~/.claude/clovi/command-audit.jsonl`):

| 훅 | kind | 내용 |
|---|---|---|
| `UserPromptSubmit` | `prompt` | 사용자 지시 — 마스킹 + 길이제한(`CLOVI_AUDIT_PROMPT_MAX`, 기본 2000) 전문 |
| `PreToolUse`/`PostToolUse` (matcher `Bash\|Write\|Edit`) | `tool` | Bash 명령/출력, Write·Edit 파일경로·변경량(±문자수) |
| `Stop`/`SubagentStop` | `response` | Claude 응답 **메타만**(길이+sha, 원문 미저장) |
| `Stop` (transcript 스캔) | `tool_error` | 실패한 도구 호출(§3.1) |
| (PreToolUse 가드) | `blocked` | 차단된 위험 명령(§4) |

### 3.1 실패 명령 처리 (중요한 동작 특이점)

- Claude Code 는 **실패한 Bash 에 PostToolUse 훅을 발화하지 않는다**(pre 만). 또한 `tool_response` 에 **exit code 가 없다**(`{stdout,stderr,interrupted}` 만).
- 따라서 실패는 `Stop` 훅에서 **transcript JSONL 의 `tool_result(is_error=true)`** 를 스캔해 잡고, 내용의 `"Exit code N"` 을 파싱한다. 턴 중복 방지로 처리한 `tool_use_id` 를 `~/.claude/clovi/.seen-tool-errors` 에 기록.

### 3.2 데이터 거버넌스

- 프롬프트: `maskSecrets()` + truncate. 응답: 메타만(전문 미보관). 명령/출력: 마스킹.
- 전사 지침("고객데이터 최소수집")상 **응답 전문은 의도적으로 미보관**(원문 필요 시 로컬 transcript 에 존재).
- 프롬프트 전문은 PII·비밀 잔존 가능 → **Loki 접근통제 + 보존기간(`CLOVI_LOKI_RETENTION`)** 정책 필수.
- 조절 env: `CLOVI_AUDIT_PROMPT_MAX`, `CLOVI_AUDIT_OUTPUT_MAX`.

### 3.3 민감 정보 감지와 Slack 알림

프롬프트에 붙여 넣은 키는 훅이 기록하기 전에 이미 모델로 전달되므로 감사 훅으로는 막지 못한다. 대신 감지한 즉시 알려 빠르게 대응하게 한다.

- `maskSecrets()` 가 아래 값을 `***종류***` 로 가리고, 레코드에 `sensitive`(예: `aws_key,phone`)를 남긴다. 원래 값은 로컬 JSONL 과 Loki 어디에도 남지 않는다.
  - 키: AWS 액세스 키, GitHub 토큰, `sk-` 토큰, Slack 토큰, 개인 키, JWT
  - 비밀: `--password` 같은 플래그 값, `password=`·`token:` 같은 키-값, `Authorization: Bearer`
  - 개인정보: 주민등록번호, 휴대전화 번호, 이메일(`noreply` 제외), 카드 번호
- 가드 훅(`policy/guard.mjs`)도 막은 명령을 같은 규칙으로 가려 기록하고 `sensitive` 를 남긴다.
- Grafana 알림 규칙(`demo/otel/grafana/provisioning/alerting/sensitive.yaml`)이 1분마다 최근 2분의 감사 로그를 보고, `sensitive` 가 있으면 사용자·호스트·종류만 담아 Slack 으로 보낸다.
- 정규식 기반이라 놓치는 값과 잘못 걸리는 값(예시 이메일, 테스트 카드 번호)이 있다.

### 3.4 훅 등록 예 (settings.json)
```json
"hooks": {
  "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node <PATH>/audit-forward.mjs" }] }],
  "PreToolUse":  [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node <PATH>/audit-forward.mjs" }] }],
  "PostToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node <PATH>/audit-forward.mjs" }] }],
  "Stop":        [{ "hooks": [{ "type": "command", "command": "node <PATH>/audit-forward.mjs" }] }]
}
```
> hooks 는 OS env 로 전달 불가 — 반드시 settings 레이어(또는 원격 정책)에 등록해야 한다.

---

## 4. 위험 명령 차단 (강제)

두 레이어:

1. **선언적 `permissions.deny`** — 정적 패턴 거부.
   ```json
   "permissions": { "deny": ["Bash(rm -rf *)","Bash(sudo *)","Read(.env)","Read(**/*.pem)","Read(**/secrets/**)"] }
   ```
2. **PreToolUse 가드 훅** (`policy/guard.mjs`) — 정규식으로 위험 패턴 검사 → **exit 2 로 셸 도달 전 차단** + 차단 시도를 `kind=blocked`(failed=true) 로 감사. deny 가 못 잡는 케이스(주석 속 `rm -rf`, `cat /etc/shadow`, `curl ... | sh` 등)를 보완.

- **감사와 분리**: `audit-forward.mjs` 는 관찰 전용(절대 차단 안 함), `guard.mjs` 는 의도적 차단자.
- **한계**: Bash deny 패턴·정규식은 셸 난독화(`s""udo`, 변수, base64)로 회피 가능 → **방어심층**이지 절대 차단 아님.

---

## 5. 비-root 거버넌스 모델 (우회 불가의 조건)

`demo/nonroot-test` 컨테이너로 검증한 결과:

| 요건 | 이유 |
|---|---|
| **비-root 사용자로 Claude 실행** | root 면 사용자가 정책 파일·env 를 직접 고칠 수 있어 모든 통제가 무력 |
| **정책 자산을 root 소유로** | `/etc/zsh/zshenv`(env), `guard.mjs`·`audit-forward.mjs`(스크립트) → 사용자 쓰기 금지 |
| **deny·훅 등록을 사용자가 못 고치는 레이어에** | 등록이 사용자 `~/.claude/settings.json` 에 있으면 사용자가 제거 가능 → **원격 Console 정책** 필요 |

검증된 사실(컨테이너):
- 비-root `dev` 가 `/etc/zsh/zshenv`·`/opt/clovi/*.mjs`·`managed-settings.json` 수정 시도 → **permission denied**.
- readonly env 덮어쓰기/`unset` → **read-only variable**. `sudo` 불가.
- 텔레메트리·감사·차단 모두 동작.
- **단, 로컬 `managed-settings.json` 은 원격관리 계정이라 컨테이너에서도 무시**(policySettings=0 재확인) → 전사 강제는 원격 Console 정책이 결론.

> host(WSL)는 root 전용이라 위 모델 적용 불가. OS-env(§2)는 그 환경의 견고한 **차선책**(가드레일)이다.

---

## 6. Grafana 대시보드 (`demo/otel`) — 패널과 함정

패널은 5개 **접이식 행**(비용 거버넌스 / 효율·품질 / 채택·사용 / 감사·보안 / 신뢰성)으로 구성. 접이식 행 = 사용자가 섹션별 보임/숨김 토글(내장). 사용자별 영구 커스터마이즈는 익명 Admin 데모로는 불가 → 실제 인증 또는 페르소나별 대시보드 분리 필요.

**디버깅하며 확인한 함정(반드시 지킬 것):**

1. **LogQL 패널의 datasource 는 `loki` 여야 한다.** Prometheus 로 두면 `'|'` 파싱 에러(`unexpected character: '|'`). (timeseries 패널 기본 datasource 가 Prometheus 라 LogQL 메트릭 패널에서 자주 실수.)
2. **Loki timeseries 의 범위는 `[$__interval]`** 사용. `[$__auto]` 는 브라우저 프론트엔드가 치환 못 해 Loki 가 리터럴을 받아 에러.
3. **LogQL 큰따옴표 정규식의 이스케이프**: `\.` 는 불법(`invalid char escape`). `[.]`(문자클래스) 또는 `\\.`(이중 백슬래시) 사용.
4. **라벨필터 `=~` 는 전체일치(anchored)**: 부분일치하려면 `command=~"(?i).*(패턴).*"` 처럼 `.*` 로 감싼다. (스트림 라벨/구조화 메타데이터 모두 해당.)
5. **변수 `server`/`user`** 는 `host_name`/`system_user` 라벨에 의존 → §2.2 의 `OTEL_RESOURCE_ATTRIBUTES` 필수.
6. **API 에러 추세** 는 실제 `claude_code.api_error` 이벤트가 있어야 표시(정상 운영 = 비어있음). 유발 검증: `ANTHROPIC_BASE_URL=http://otel-collector:4318 claude -p "hi"`(빠른 4xx). `127.0.0.1:1` 같은 죽은 IP 는 hang 으로 flush 안 됨.

진단 팁: 패널 우상단 빨간 삼각형 = 쿼리 에러. **Grafana 컨테이너 로그**(`docker logs clovi-grafana | grep -i 'error\|status=error'`)에 실제 LogQL 과 에러 메시지가 남는다.

---

## 7. 검증 절차 (claude -p 기반)

원칙: **직접 메트릭/로그를 주입하지 않는다.** `claude -p` 로 실제 활동을 일으키고, 기준선(fence) 시각 이후의 신선한 데이터로 확인한다.

```bash
T0=$(date +%s)
# 컨테이너(비-root)에서 다목적 세션 — 프롬프트·도구·코드라인·실패·위험패턴 동시 발생
docker exec -u dev clovi-claude-test zsh -lc 'echo "..." | claude -p --allowedTools "Bash Write Edit"'
# 이후 Loki/Prometheus 에서 ts > T0 확인 (메트릭은 :8889, 로그는 service_name 필터)
```
신호별 확인 쿼리는 `demo/otel/README.md` 및 본 문서 §3 참조.

---

## 8. 알려진 한계 / TODO

- [ ] **원격 Console 정책 미설정** — 현재 host 는 OS-env 차선책. 전사 우회불가 강제를 위해 조직 관리자에 의한 Console 관리형 정책(env·hooks·deny) 설정 필요.
- [ ] **셸 우회** — OS-env/deny/가드는 다른 셸·`env -i`·난독화로 우회 가능. 강한 격리는 비-root + 컨테이너/제한 셸.
- [ ] **감사 데이터 거버넌스** — 프롬프트 전문 보관에 대한 Loki 접근통제·보존기간 정책 수립.
