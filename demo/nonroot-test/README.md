# 비-root 거버넌스 검증 컨테이너

Claude Code 텔레메트리·명령감사 정책이 **비특권 사용자 환경에서 강제(변조 불가)되는지** 검증하는 일회용 컨테이너.

호스트가 root 전용(WSL)이라 정책 파일 잠금이 무의미한 문제를, Ubuntu 24.04 + 비-root 사용자(`dev`)로 재현해 확인한다.

## 전제
- `demo/otel` 의 OTEL 스택이 떠 있어야 한다 (`otel_default` 네트워크의 `otel-collector:4318` 로 전송).
- 사내 TLS 인터셉션 환경이면 사내 루트 CA(`*.crt`)를 `ca/` 에 넣는다 (`.gitignore` 로 커밋 제외).

## 사용
```bash
./build.sh          # policy/audit-forward.mjs 복사 후 이미지 빌드
./run.sh            # otel_default 네트워크에 컨테이너 기동
docker exec -it -u dev clovi-claude-test zsh   # 들어가서
claude              # 로그인(OAuth)
```

## 구성 (거버넌스 설계)
| 자산 | 소유/위치 | 사용자(dev) 변조 |
|---|---|---|
| 텔레메트리 env | root `/etc/zsh/zshenv` + `typeset -r` | 불가 (쓰기 거부·readonly) |
| 감사 스크립트 | root `/opt/clovi/audit-forward.mjs` (0755) | 불가 (쓰기 거부) |
| managed-settings | root `/etc/claude-code/managed-settings.json` | 불가 (쓰기 거부) — 단, 원격관리 계정에선 Claude 가 무시 |
| 감사 훅 등록 | dev `~/.claude/settings.json` | **가능**(편집됨) — 훅 강제는 원격정책 필요 |

## 검증 결과 (2026-06-22)
- ✅ 텔레메트리 컨테이너→Collector 도달 (`system_user=dev`, `host_name=<container>`)
- ✅ 감사 훅 발화 (node 필요) → `~/.claude/clovi/command-audit.jsonl` + Loki
- ✅ 비-root 사용자가 root 소유 정책 파일 / readonly env / sudo 를 모두 변조 불가
- ⚠️ 로컬 `managed-settings.json` 은 `policySettings=0` 으로 무시됨 → **전사 강제는 조직 원격정책(Anthropic Console)이 필수**

## 명령 감사 범위 (prompt / 행위 / 응답)

`policy/audit-forward.mjs` 가 `claude-code-audit` 스트림(로컬 JSONL + Loki)에 다음을 기록:
- **사용자 지시(prompt)** — 마스킹·길이제한 전문 (`UserPromptSubmit` 훅)
- **실제 행위(tool)** — Bash 명령/출력, Write·Edit 파일경로·변경량(±문자수) (`Pre/PostToolUse`, matcher `Bash|Write|Edit`)
- **Claude 응답(response)** — 메타데이터만(길이+sha), **원문 미저장** (`Stop` 훅; 원문은 로컬 transcript 에 존재)

### ⚠️ 데이터 거버넌스 주의
- 프롬프트 전문은 비밀·PII·고객데이터를 담을 수 있음 → `maskSecrets()` + `CLOVI_AUDIT_PROMPT_MAX`(기본 2000자) truncate 적용. 그래도 민감정보 잔존 가능하니 **Loki 접근통제·보존기간(`CLOVI_LOKI_RETENTION`)** 정책 필수.
- 응답은 의도적으로 메타만 보관(전사 지침 "고객데이터 최소수집"). 포렌식상 전문 보존이 의무면 `Stop` 훅에서 본문 기록으로 전환 가능(별도 검토).
- 캡처량 조절 env: `CLOVI_AUDIT_PROMPT_MAX`, `CLOVI_AUDIT_OUTPUT_MAX`.

## 정리
```bash
docker rm -f clovi-claude-test
```
