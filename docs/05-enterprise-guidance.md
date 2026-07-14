# 05 · 전사 지침 (관리형 CLAUDE.md)

정책(강제)과 별개로, 전사 공통 **지침**을 관리형 `CLAUDE.md`로 배포합니다. 모든 세션에 자동 주입되고 최고 우선순위로 concat됩니다(유저/프로젝트 CLAUDE.md보다 먼저). **강제가 아니라 유도**입니다.

## OS별 경로 (⚠ Windows는 settings와 다름)

| OS | 경로 |
|---|---|
| Linux/WSL | `/etc/claude-code/CLAUDE.md` |
| macOS | `/Library/Application Support/ClaudeCode/CLAUDE.md` |
| Windows | `C:\Program Files\ClaudeCode\CLAUDE.md` |

> settings는 `C:\ProgramData\...`, CLAUDE.md는 `C:\Program Files\...` — 경로가 다릅니다. fleet 배포 전 docs 재확인 권장.

## 배포

`policy install`이 `policy/company-claude.md`를 위 경로로 함께 배포합니다(`.bak` 백업·감사 동반). 생략하려면:
```bash
sudo npx @clovi/harness policy install --no-claude-md
```

## 베스트 프랙티스

- **<200줄, 구조적(헤더·불릿), 구체적·명령형.** 매 세션 주입되므로 토큰·준수율 둘 다 영향.
- **CLAUDE.md=유도 / settings=강제** 역할 분리. 막을 건 정책에, 안내할 건 여기에.
- **Claude가 행동에 옮길 수 있는 지침만.** "PR 머지/CI/배포 승인" 같은 *사람 프로세스*는 넣지 말 것(모델 컨텍스트 낭비). 단 "위험 작업은 승인 받기" 같은 가드레일은 유효.
- 언어·언어별 규칙은 `@경로` import 로 연결 가능(중첩은 최대 4단계까지; import 해도 토큰은 줄지 않음).

## 내용 (`policy/company-claude.md`)

현재 템플릿 섹션: 언어 · 보안 · 코드 · 위험 작업 · 프로젝트별 규칙 포인터. 회사 실정에 맞게 편집하세요.
