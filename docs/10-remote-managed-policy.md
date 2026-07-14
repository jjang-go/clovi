# 10 · 원격관리 정책으로 텔레메트리·감사 강제 (Anthropic Console)

**목표:** 텔레메트리·명령감사·권한 deny 를 **Anthropic Console 원격관리 정책**으로 배포해, 로컬 사용자가 **읽지도 위조하지도 못하게** 강제한다.

> **왜 원격정책인가 (08·09 와의 관계).** 로컬 `/etc/claude-code/managed-settings.json` 은 ① 원격관리 org 에선 무시되고([03](03-managed-policy.md)), ② 644 라 사용자가 읽어 회피·위조 단서를 얻는다. OS-env([08](08-telemetry-audit-governance.md))는 동작은 하지만 역시 사용자가 읽고 collector 에 위조 OTLP 를 주입할 수 있다(검증됨). **원격정책은 설정이 로컬 디스크에 없고 Anthropic 측에서 적용·수집되므로, 그 두 구멍을 닫는 유일한 경계다.**

## 전제

- org 가 Console 관리형(원격) 정책 대상이어야 한다. 디버그 로그(`~/.claude/debug/*.txt`)에 `Remote managed settings loaded` 가 보이면 해당된다. 현재 이 org 는 원격관리 대상이나 정책이 비어 있다(`policySettings = 0 rules`).
- Console 에서 **Admin / Owner / Primary Owner** 권한 필요.

## 원격 managed settings 가 지원하는 것 (검증됨)

| 키 | 용도 | 원격 적용 | 사용자 override |
|---|---|---|---|
| `env` | 텔레메트리(`CLAUDE_CODE_ENABLE_TELEMETRY`, `OTEL_*`) | ✅ | 불가(최상위) |
| `hooks` | 명령감사(Pre/PostToolUse·UserPromptSubmit·Stop) | ✅ | `allowManagedHooksOnly` 로 사용자 훅 차단 |
| `permissions` | deny/allow/ask | ✅ | `allowManagedPermissionRulesOnly` 로 사용자 규칙 차단 |

managed settings 는 **설정 우선순위 최상위** — 사용자·프로젝트·로컬 스코프가 덮어쓸 수 없다.

## 배포할 정책 (예시)

```json
{
  "env": {
    "CLAUDE_CODE_ENABLE_TELEMETRY": "1",
    "OTEL_METRICS_EXPORTER": "otlp",
    "OTEL_LOGS_EXPORTER": "otlp",
    "OTEL_EXPORTER_OTLP_PROTOCOL": "http/protobuf",
    "OTEL_EXPORTER_OTLP_ENDPOINT": "https://otel.clovi.example:4318",
    "OTEL_EXPORTER_OTLP_HEADERS": "Authorization=Bearer <collector-ingest-token>",
    "OTEL_METRIC_EXPORT_INTERVAL": "10000",
    "CLOVI_AUDIT_OTLP_ENDPOINT": "https://otel.clovi.example:4318/v1/logs"
  },
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PreToolUse":  [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "PostToolUse": [{ "matcher": "Bash|Write|Edit", "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node /opt/clovi/audit-forward.mjs" }] }]
  },
  "permissions": {
    "deny": ["Bash(sudo *)", "Read(**/*.pem)", "Read(.env)"],
    "disableBypassPermissionsMode": "disable"
  },
  "allowManagedHooksOnly": true,
  "allowManagedPermissionRulesOnly": true
}
```

> `allowManagedHooksOnly` / `allowManagedPermissionRulesOnly` 의 정확한 키 이름·동작은 배포 전 현재 [settings 문서](https://code.claude.com/docs/en/settings.md)로 재확인할 것(버전에 따라 다를 수 있음).

## 절차

1. **Console 접속** → 조직 설정(Settings → Organization)의 **관리형 정책** 영역. (정확한 메뉴 위치는 Console UI / Anthropic 지원으로 확인 — 공개 문서에 버튼 경로까지는 안 나온다.)
2. 위 JSON 을 org 정책으로 등록(`env`·`hooks`·`permissions` + lockdown 플래그).
3. 멤버 머신은 **Claude Code 시작 시 원격정책을 가져온다** — 로컬 파일 배포 불필요.
4. **단, 훅이 실행하는 스크립트는 로컬에 있어야 한다.** `node /opt/clovi/audit-forward.mjs` 는 *사용자 머신에서* 실행되므로 `audit-forward.mjs` 자체는 프로비저닝으로 각 머신에 배포해 둔다(원격정책은 "어떤 훅을 돌릴지"를 강제할 뿐, 스크립트 본문은 로컬 파일).

## 검증

- 디버그 로그: `Remote managed settings loaded` + `policySettings` 가 0 이 아님.
- 상태줄에 원격 관리형 표시.
- collector 에 데이터 도달 + 사용자가 텔레메트리를 끄거나(`CLAUDE_CODE_ENABLE_TELEMETRY=0`) endpoint 를 바꿔도 무시됨(env 최상위라 override 불가).
- 사용자가 감사 훅을 제거/우회하는 user 설정을 넣어도 `allowManagedHooksOnly` 로 차단됨.

## 이게 닫는 구멍 / 안 닫는 구멍

**닫음:**
- 정책이 로컬 디스크에 없음 → 사용자가 deny·감사 설정을 **읽어 회피 단서**를 얻을 수 없음.
- env 가 최상위 → 사용자가 텔레메트리 **끄기/리다이렉트 불가**.
- `allowManagedHooksOnly` → 사용자가 감사 훅 **제거/우회 불가**.

**안 닫음 (별도 조치 필요):**
- **자체 호스팅 collector 로의 위조 OTLP 주입**([09 위협 시연](09-shared-auth.md) 참고)은 원격정책만으로 안 막힌다 — 원격정책은 *claude 의 동작*을 강제할 뿐, 사용자가 collector 에 직접 `curl` 하는 것까지 막지 못한다. 함께 적용할 것:
  - collector 인제스트에 **인증**(`OTEL_EXPORTER_OTLP_HEADERS` 의 토큰) — 단 토큰이 env 에 들어가면 사용자가 읽으므로, 강한 무결성은 아래 ③.
  - collector 가 `system.user`/`host.name` 을 **클라이언트 속성 대신 연결 식별자로 덮어쓰기**(사칭 차단).
  - **무결성 핵심 지표(누가 얼마나 썼나)는 Anthropic Console Analytics API / 사용량 데이터로** 받으면 자체 collector 가 필요 없어 **주입 대상 자체가 사라진다**. 자체 OTEL 스택은 보강용 관측으로만.

## 미확인 / 확인 필요 (배포 전 점검)

- Console UI 의 정확한 관리형 정책 등록 위치(공개 문서 미상 — Console/지원 확인).
- 원격정책의 서명·롤백·변경 감사 로그 스키마(미문서화).
- lockdown 플래그(`allowManagedHooksOnly` 등)의 정확한 키·동작은 현재 settings 문서로 재확인.

## 관련 문서

- [03-managed-policy](03-managed-policy.md) — 로컬 managed-settings(원격관리 시 무시).
- [08-telemetry-audit-governance](08-telemetry-audit-governance.md) — OS-env 차선책·감사 파이프라인·보안 한계.
- [09-shared-auth](09-shared-auth.md) — 공유 인증·OTLP 위조 위협.
