# 02 · 개발자 설치 (admin 불필요)

개발자 본인 머신에서 유저/프로젝트 스코프를 세팅합니다. 관리자 권한이 필요 없습니다.

## 1) 유저 스코프 부트스트랩

```bash
npx @clovi/harness install
```
- 사내 마켓플레이스 등록 + `clovi@clovi`(사내 harness 플러그인)·`ecc@clovi`(업스트림 ECC 에이전트·스킬·커맨드 번들) enable 을 `~/.claude/settings.json`에 병합.
- 끝나면 **Claude Code 재시작**.

## 2) 플러그인 로드 (로컬 테스트 시)

마켓 URL이 사내 git이 아닌 로컬이면:
```bash
claude plugin marketplace add <clovi-plugin 경로>
claude plugin install clovi@clovi
```
이후 세션에서 `/clovi:doctor`, `/clovi:update`, `/clovi:init-project` 사용 가능.

## 3) 프로젝트 스코프 작성

레포 루트에서:
```bash
npx @clovi/harness init --with-ecc
```
- `<repo>/.claude/settings.json`에 `enabledPlugins` 등 팀 공유 설정을 병합(기존 키 보존).
- **커밋**해서 팀과 공유.

## 4) 진단

```bash
npx @clovi/harness doctor        # 사람용 요약
npx @clovi/harness doctor --json # 스크립트용
```
3스코프(유저/프로젝트/관리형) 상태와 정책 적용 여부를 보고합니다.

## 5) 업데이트

```bash
/clovi:update          # ecc + clovi 최신화 (단계 배포)
npx @clovi/harness update --check
```
> 플러그인 코드 업데이트는 **명시적·단계적**입니다(무인 강제 아님). 정책(config) 자동화는 [03](03-managed-policy.md) 참고.
