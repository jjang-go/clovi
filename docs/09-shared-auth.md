# 09 · 공유 인증(setup-token) — 신규 사용자 무로그인

**목표:** 팀 구독 계정 1개로 발급한 장기 OAuth 토큰을 시스템 env에 한 번 박아, 현재·미래의 모든 사용자가 **인터랙티브 로그인 없이** Claude Code를 쓰게 한다.

## 모델

- 팀 시트 1개를 전원이 공유한다 → 토큰도 **하나**면 된다.
- `claude setup-token` 으로 발급한 장기 토큰을 `CLAUDE_CODE_OAUTH_TOKEN` 으로 노출하면 Claude Code 가 브라우저 로그인을 건너뛴다.
- 그 토큰을 텔레메트리 env 와 **같은 파일**(`/etc/zsh/zshenv`, root 소유, 모든 zsh 호출이 가장 먼저 source)에 두면, 신규 계정은 **자동 상속**한다 — 계정별 시드·복사 불필요.

> 이 방식은 한 시트를 여러 사람이 공유하는 전제다. **사용량 한도가 공유**되고(동시 사용자 많으면 한도에 빨리 걸림), per-seat 약관 준수 여부는 조직이 판단·책임진다. 규모가 커지면 API 키 종량제 / Bedrock·Vertex 전환을 검토한다(별개 과금) — 배경은 [05-enterprise-guidance](05-enterprise-guidance.md).

## Phase 1 — root 1회 (서버 초기 세팅)

1. **토큰 발급** (팀 계정으로 로그인된 root):

   ```sh
   claude setup-token
   ```

   출력된 토큰 문자열(`sk-ant-oat...`)을 복사한다.

2. **시스템 env 에 주입** — 헬퍼가 `/etc/zsh/zshenv` 에 관리 블록을 멱등하게 박는다. 토큰은 **stdin** 으로만 전달해 `ps`·셸 히스토리 노출을 피한다:

   ```sh
   # 실행 후 토큰을 붙여넣고 Ctrl-D (argv·히스토리에 토큰이 남지 않음)
   sudo node /path/to/clovi-plugin/policy/inject-claude-token.mjs
   ```

   결과 블록(텔레메트리 블록은 그대로 보존):

   ```sh
   # >>> clovi claude-auth (managed; do not edit) >>>
   export CLAUDE_CODE_OAUTH_TOKEN='sk-ant-oat...'
   typeset -r CLAUDE_CODE_OAUTH_TOKEN
   # <<< clovi claude-auth <<<
   ```

   - `--dry-run` 으로 쓰기 전 계획만 출력할 수 있다(토큰은 끝 4자리만 표시).
   - `--file <경로>` 로 대상 파일을 바꿀 수 있다(기본 `/etc/zsh/zshenv`, 테스트용).
   - 텔레메트리를 박는 기존 프로비저닝 단계가 있다면 그 직후에 이 명령을 끼워 넣는다.

3. **검증:**

   ```sh
   zsh -c 'print -r -- ${CLAUDE_CODE_OAUTH_TOKEN:+set}'   # → set
   claude -p "ok"                                          # 로그인 프롬프트 없이 응답
   ```

4. **신규 user 대화형 TUI 무마찰 (온보딩 스킵):** 토큰만으로 `claude -p`(원샷)는 바로 되지만, **대화형 `claude`(TUI)는 첫 실행 시 온보딩(테마/Welcome)** 을 띄운다(토큰 인증과 무관한 별개 게이트). 신규 user가 설정 없이 바로 쓰게 하려면 온보딩 완료 상태를 `/etc/skel` 에 심는다 — `useradd -m` 시 자동 상속:

   ```sh
   sudo install -D -m 644 policy/skel-claude.json /etc/skel/.claude.json
   ```

   - `policy/skel-claude.json` = `{"hasCompletedOnboarding": true, "theme": "dark"}`. 테마는 취향대로.
   - 기존 user에게도 적용하려면 각 홈의 `~/.claude.json` 에 같은 키를 머지(없는 키만 추가)한다.
   - 폴더 신뢰 다이얼로그("trust this folder?")는 폴더당 1회 남는 *안전 프롬프트*다(로그인 아님). `~/.claude.json` 의 `projects` 에 경로별 `hasTrustDialogAccepted: true` 로 미리 수락할 수 있다.
   - ⚠️ TUI 하단 **"Not logged in · Run /login"** 은 표시일 뿐 — 토큰(API Usage Billing)으로 인증·사용된다. **`/login` 을 누르면 개인 OAuth 로 빠져 공유 모델이 깨지니 누르지 말 것.**

## Phase 2 — 사용자 추가할 때마다

- **인증: 할 일 없음.** `/etc/zsh/zshenv` 가 시스템 전역이라 신규 계정이 토큰을 자동 상속한다(동일 토큰 사용 자동 충족).
- **하네스(선택):** 그 사용자/리포에서 ECC 를 함께 깔려면 — 자세한 동작은 [init-project 커맨드](../commands/init-project.md) 참고:

  ```sh
  npx @clovi/harness init --with-ecc
  ```

- **검증:** 해당 사용자로 `claude -p "ok"` 가 로그인 없이 동작.

## 로테이션 / 폐기

- **로테이션:** `claude setup-token` 재발급 → Phase 1-2 명령 재실행. 관리 블록이 **교체**되며 중복되지 않는다.
- **단일 장애점:** 토큰 만료·폐기 시 전원 동시 중단. 갱신은 위 한 단계로 끝난다.

## 시크릿·거버넌스 주의

- 토큰 = **계정 전체 접근 시크릿**. 상속을 위해 `/etc/zsh/zshenv` 는 644(전 사용자 읽기 가능)일 수밖에 없다 — 텔레메트리 env 와 동일 노출 수준. `typeset -r` 로 사용자 임의 override 를 막는다([08 참고](08-telemetry-audit-governance.md)).
- **레포·커밋에 토큰을 절대 넣지 않는다.** OS env 시크릿이지 코드가 아니다. `/etc/zsh/zshenv` 는 시스템 파일이라 이 리포의 추적 대상이 아니다.
- `typeset -r` 은 같은 셸 계열 내 덮어쓰기만 막는다(`env -i`·다른 셸 우회는 못 막음) — 강제 경계는 [08 §보안 한계](08-telemetry-audit-governance.md) 와 동일.

## 관련 문서

- [08-telemetry-audit-governance](08-telemetry-audit-governance.md) — 같은 `/etc/zsh/zshenv` 채널·`typeset -r` 패턴.
- [05-enterprise-guidance](05-enterprise-guidance.md) — 구독 vs API 키 vs Bedrock/Vertex 선택.
