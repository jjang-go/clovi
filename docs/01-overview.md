# 01 · 개요

clovi 사내 Claude Code 하네스. **하나의 패키지**로 3개 설정 스코프 + 전사 지침을, 업스트림 `ecc` 플러그인 위에 얹습니다(ecc는 재export — 복제·고정하지 않음).

## 3개 스코프

| 스코프 | 파일 | 소유자 | 설정 주체 | 성격 |
|---|---|---|---|---|
| 관리형 정책 | OS별 `managed-settings.json` | root/admin | MDM 또는 IT | **강제** |
| 유저 | `~/.claude/settings.json` | 개발자 | `clovi-harness install` | 개인 기본값 |
| 프로젝트 | `<repo>/.claude/settings.json` | 레포 | `clovi-harness init` | 팀 공유 |

여기에 **전사 지침**(관리형 `CLAUDE.md`)이 더해져 **강제 + 유도** 2축이 됩니다.

## 강제(enforcement) vs 유도(guidance)

- **managed-settings.json** = 막는다. 권한 deny·MCP 허용목록·telemetry·명령 감사. 유저가 못 덮어씀.
- **CLAUDE.md** = 시킨다·알린다. 전사 코딩/보안 지침. 모델이 따르려 하지만 강제는 아님.

## 구성요소

| 경로 | 내용 |
|---|---|
| `.claude-plugin/` | 플러그인 매니페스트 + 사내 마켓플레이스(clovi + ecc) |
| `commands/` | `/clovi:update`, `/clovi:doctor`, `/clovi:init-project` |
| `hooks/` | SessionStart 업데이트·정책 상태 알림(읽기 전용) |
| `.mcp.json` | 승인된 사내 MCP 서버 |
| `installer/` | `@clovi/harness` npx CLI |
| `policy/` | 정책 베이스·회사 config·렌더러·서명·감사 포워더·전사 CLAUDE.md |
| `templates/` | 프로젝트 스코프 설정 템플릿 |

## CLI 한눈에

| 명령 | 용도 | 문서 |
|---|---|---|
| `clovi-harness install` | 유저 스코프 부트스트랩 | [02](02-developer-setup.md) |
| `clovi-harness init` | 프로젝트 스코프 템플릿 | [02](02-developer-setup.md) |
| `clovi-harness doctor` | 3스코프 진단 | [02](02-developer-setup.md) |
| `clovi-harness policy install` | 관리형 정책 배포 | [03](03-managed-policy.md) |
| `clovi-harness policy sign/keygen` | 정책 서명 | [04](04-policy-signing.md) |
| `clovi-harness policy verify` | 드리프트 탐지·재적용 | [06](06-no-mdm-fallback.md) |

## 읽는 순서

1. 개발자 → [02 · 개발자 설치](02-developer-setup.md)
2. IT/관리자 → [03 · 관리형 정책 배포](03-managed-policy.md) → [04 · 정책 서명](04-policy-signing.md) → [05 · 전사 지침](05-enterprise-guidance.md) → [07 · MDM 배포 프로파일](07-mdm-deployment.md)
3. MDM 없는 환경 → [06 · fallback](06-no-mdm-fallback.md)
4. 운영·실측 → [08 · 텔레메트리·감사·거버넌스](08-telemetry-audit-governance.md) · [09 · 공유 인증(무로그인)](09-shared-auth.md) · [10 · 원격관리 정책 강제](10-remote-managed-policy.md)
