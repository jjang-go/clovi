# 03 · 관리형 정책 배포 (IT / MDM)

최상위 우선순위 스코프. **유저가 덮어쓸 수 없습니다.** 개발자가 아니라 IT/MDM이 배포합니다.

> ⚠️ **원격관리 조직 주의:** 머신이 Anthropic Console 원격관리 정책을 받으면 이 로컬 `managed-settings.json` 은 **무시**됩니다(Claude Code 가 조직 정책을 읽어 들이는 *managed 슬롯* 이 원격 정책으로 대체되고, 로컬 파일의 적용 규칙 수가 0 이 됨 — 디버그 로그의 `policySettings`=0 으로 확인). 그 환경의 텔레메트리·감사·권한 강제는 [08 · 텔레메트리·감사·거버넌스](08-telemetry-audit-governance.md) 를 따르세요.

## OS별 경로

| OS | 경로 |
|---|---|
| Linux/WSL | `/etc/claude-code/managed-settings.json` |
| macOS | `/Library/Application Support/ClaudeCode/managed-settings.json` |
| Windows | `C:\ProgramData\ClaudeCode\managed-settings.json` |

CLI가 OS를 감지해 경로를 자동 선택합니다.

## 거버넌스 4가지

1. **권한 deny** — 위험 명령(`rm -rf`, `sudo`)·민감 경로(`~/.ssh`, `.env`, `*.pem` 등) 차단.
2. **MCP 허용목록** — `enableAllProjectMcpServers:false` + `enabledMcpjsonServers`.
3. **텔레메트리** — `CLAUDE_CODE_ENABLE_TELEMETRY` + OTLP(옵션).
4. **명령 내용 감사** — `PreToolUse(Bash)` 훅이 명령을 기록([06](06-no-mdm-fallback.md) 참고).

deny 규칙 상세·문법은 베이스 템플릿 `policy/managed-settings.base.json` 참조.

## 1) 회사 설정 작성

```bash
cp policy/company.config.example.json policy/company.config.json
# otelEndpoint·mcpAllowlist·auditCommand·policyVersion 편집
```
- `otelEndpoint`를 비우면 텔레메트리 전부 생략(OTEL 서버 없을 때).
- (없으면 install이 example에서 자동 생성)

## 2) 한 명령으로 배포

```bash
sudo npx @clovi/harness policy install
```
- OS 경로의 **디렉터리 생성 + 파일 작성**을 알아서 처리.
- POSIX에서 권한이 없으면 **자동 sudo 재실행**. Windows는 관리자 PowerShell에서 실행.
- 기존 파일은 `.bak`으로 백업. 전사 공통 `CLAUDE.md`도 함께 배포([05](05-enterprise-guidance.md)).

### 유용한 플래그
| 플래그 | 효과 |
|---|---|
| `-i`, `--interactive` | 단계마다 y/N 확인 |
| `--dry-run` | 적용 없이 렌더 결과만 출력 |
| `--no-telemetry` | OTEL/텔레메트리 env 제거 |
| `--no-claude-md` | 전사 CLAUDE.md 배포 생략 |
| `--path <p>` | 테스트용 임의 경로(권한 체크·CLAUDE.md 생략) |

## 3) 상태·해제

```bash
npx @clovi/harness policy status      # 배포본 vs 기대 버전 드리프트
sudo npx @clovi/harness policy uninstall  # .bak 복원 / 제거
```

## MDM 연동
`policy install`을 MDM(Jamf/Intune/Ansible)의 SYSTEM/root 잡으로 등록하고 주기 재적용시키면, 정책이 **지울 수 없고 자가 치유**됩니다(개발자가 비-admin 일 때 성립 — 전제는 [07 · 강제가 성립하는 3가지 전제](07-mdm-deployment.md)). MDM이 없으면 [06 · fallback](06-no-mdm-fallback.md).

> 서명 강제는 [04 · 정책 서명](04-policy-signing.md)을 먼저 적용하세요.
