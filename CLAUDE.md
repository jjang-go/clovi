<!--
Third-party content begins below: the behavioral guidelines are reproduced
from https://github.com/multica-ai/andrej-karpathy-skills under the MIT License.
See THIRD_PARTY_NOTICES.md for attribution and the license notice.
-->

# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

<!-- End of third-party Karpathy-Inspired Claude Code Guidelines. -->

---

# clovi-plugin

Node.js (ESM, node>=18) — clovi 사내 Claude Code 하네스.
업스트림 `ecc` 플러그인을 감싸(re-export) 배포하고, 관리형 MDM 정책(`managed-settings.json` + 관리형 `CLAUDE.md`)을 OS 경로에 배포한다. ECC는 복제·벤더링하지 않는다.

## 명령어

| 목적 | 명령 |
|---|---|
| 테스트 | `cd installer && npm test`  (내부적으로 `node --test`) |
| 빌드 / 린트 / 타입체크 / 개발서버 | 없음 (해당 도구 미설정) |

## 구조

- `installer/` — npm 패키지 `@clovi/harness` (bin: `clovi-harness`). 소스는 `src/` (`cli.mjs`, `render.mjs`, `merge.mjs`, `sign.mjs`, `paths.mjs`), 테스트는 `test/*.test.mjs`.
- `policy/` — 배포될 관리형 정책 데이터. `managed-settings.base.json`(권한 deny·MCP 허용목록·telemetry·감사), `company-claude.md`(배포되는 관리형 전사 CLAUDE.md), `company.config.example.json`, `audit-forward.mjs`.
- `templates/` — 프로젝트 스코프 설정 템플릿(`project-settings.json`).
- `docs/` — 01~07 단계별 운영 문서.
- `proposals/` — 검토 중·미적용 제안(`vm-centric-deployment.md`).
- `demo/otel/` — OpenTelemetry 감사 데모(레포 본체 아님).

## 작업 규칙

- 비밀값 금지: `policy/company.config.json`, `policy/managed-settings.signed.json`, `policy/keys/`는 `.gitignore` 대상이며 절대 커밋하지 않는다.
- `.claude/settings.json`은 커밋되지만 `.claude/settings.local.json`은 커밋하지 않는다.
- ECC 에이전트·스킬·커맨드는 `ecc@ecc` 플러그인(`.claude/settings.json`의 `enabledPlugins`)으로 제공된다 — 이 레포에 복사·벤더링하지 않는다.
- 전사 공통 지침은 관리형 `/etc/claude-code/CLAUDE.md`가 담당한다. 이 파일은 레포 고유 사항만 다룬다.
