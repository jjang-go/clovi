# 06 · MDM 없는 환경 (fallback)

MDM이 없으면 정책을 *강제*할 수 없습니다(개발자가 admin 이거나, WSL 에서는 sudo 를 자유롭게 써 root 경로를 직접 고칠 수 있음). 대신 **적용 + 드리프트 탐지 + 감사 보고 + 자동 재적용**으로 운영합니다. 막지는 못하지만 준수·유지·가시성은 확보됩니다.

## MDM 있는지 확인 (Windows)

```powershell
dsregcmd /status      # AzureAdJoined / MDMUrl 확인
Get-ChildItem "HKLM:\SOFTWARE\Microsoft\Enrollments" -EA 0 |
  Get-ItemProperty | ? { $_.ProviderID -eq "MS DM Server" }
```
- `MDMUrl`/위 결과가 있으면 Intune 등록됨 → [03](03-managed-policy.md)의 진짜 강제 경로.
- 없으면(Entra만) → 아래 fallback.

## fallback 운영

1. **1회 적용** (admin):
   ```bash
   sudo npx @clovi/harness policy install
   ```
2. **주기 검증·재적용** — OS 스케줄러에 등록:
   ```bash
   sudo clovi-harness policy verify --reapply
   ```
   - 드리프트면 **exit 2** + 감사 기록, 권한 있으면 재적용.
   - Linux/WSL: cron·systemd timer / macOS: launchd / Windows: 작업 스케줄러.
3. **감사 수집** — `~/.claude/clovi/policy-audit.jsonl`(필드: `ts`,`host`,`action`,`status`,`version`)을 IT가 수집.
4. **세션 가시성** — SessionStart 훅이 정책 미적용/드리프트를 알림.
5. **점검** — `clovi-harness policy status` 또는 `/clovi:doctor`.

## 명령 내용 감사 (`audit-forward.mjs`)

`PreToolUse(Bash)` 훅이 실행 명령을 `policy/audit-forward.mjs`로 전달 → 비밀값 마스킹 후 로컬 `~/.claude/clovi/command-audit.jsonl`에 기록(항상 exit 0). 사내 수집기 전송은 `CLOVI_AUDIT_HTTP_ENDPOINT` env만 설정하면 활성화.

## 한계 (정직하게)

개발자가 admin이면 작정하면 정책을 지울 수 있습니다. fallback은 *기본 준수 + 이탈 탐지·보고*이지 *강제*가 아닙니다. 진짜 강제가 필요하면 IT에 Intune 등록을 요청해 [03](03-managed-policy.md) 경로로 전환하세요.
