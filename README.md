# clovi harness

기업용 Claude Code 하네스. 하나의 패키지로 **3개 설정 스코프 + 전사 지침**을, 업스트림 `ecc` 플러그인 위에 얹습니다(ecc는 재export — 복제·고정하지 않음).

- **강제(enforcement)** → `managed-settings.json` (권한 deny·MCP 허용목록·telemetry·명령 감사)
- **유도(guidance)** → 관리형 `CLAUDE.md` (전사 코딩/보안 지침)

## 빠른 시작

**개발자 (admin 불필요)**
```bash
npx @clovi/harness install     # 유저 스코프 + 마켓 등록 → Claude Code 재시작
npx @clovi/harness init --with-ecc   # 레포에 프로젝트 스코프(커밋)
npx @clovi/harness doctor      # 3스코프 진단
```

**IT / 관리자**
```bash
cp policy/company.config.example.json policy/company.config.json   # 값 편집
sudo npx @clovi/harness policy install      # OS 경로에 정책+CLAUDE.md 배포
```

## 문서 (step by step)

| # | 문서 | 대상 |
|---|---|---|
| 01 | [개요](docs/01-overview.md) | 모두 |
| 02 | [개발자 설치](docs/02-developer-setup.md) | 개발자 |
| 03 | [관리형 정책 배포](docs/03-managed-policy.md) | IT/MDM |
| 04 | [정책 서명](docs/04-policy-signing.md) | IT |
| 05 | [전사 지침 (관리형 CLAUDE.md)](docs/05-enterprise-guidance.md) | IT |
| 06 | [MDM 없는 환경 fallback](docs/06-no-mdm-fallback.md) | IT |
| 07 | [MDM 배포 프로파일 (Intune/Jamf/WSL)](docs/07-mdm-deployment.md) | IT/MDM |
| 08 | [텔레메트리·감사·거버넌스 (실측 운영)](docs/08-telemetry-audit-governance.md) | IT/운영 |
| 09 | [공유 인증 (setup-token · 무로그인)](docs/09-shared-auth.md) | IT/운영 |
| 10 | [원격관리 정책으로 텔레메트리·감사 강제 (Console)](docs/10-remote-managed-policy.md) | IT/운영 |

## 데모 (직접 체험)

관리형 정책이 수집하는 **사용량·비용·로그·명령 감사**를 로컬 Grafana로 직접 띄워볼 수 있습니다. admin 권한 불필요, `docker compose up -d` 한 줄로 시작합니다.

| 데모 | 보여주는 것 | 문서 |
|---|---|---|
| 텔레메트리·대시보드 | OTEL 스택(Collector·Prometheus·Loki·Grafana) + 비용/효율/채택/감사/신뢰성 대시보드 | [demo/otel/README.md](demo/otel/README.md) |
| 비-root 거버넌스·감사 | Ubuntu 컨테이너에서 비특권 사용자 대상 정책 강제·명령 감사 검증 | [demo/nonroot-test/README.md](demo/nonroot-test/README.md) |

비-root 데모 컨테이너(사용자 `dev`)에서 실제 Claude Code 세션을 돌린 대시보드입니다. 감사·보안 섹션에서 프롬프트의 AWS 키가 `***AWS_KEY***` 로 가려지고(`sensitive=aws_key`), 가드 훅이 막은 `sudo` 명령이 보안 레드플래그와 실패 명령에 남습니다.

![clovi Grafana 대시보드: 감사·보안 섹션을 펼친 화면](docs/images/grafana-dashboard.png)

> ⚠️ 머신이 Anthropic Console **원격관리** 대상이면 로컬 `managed-settings.json` 이 무시되어 `policy install` 만으로는 텔레메트리가 흐르지 않습니다. **내 환경이 원격관리 대상인지 확인하는 법**과 OS-env / 런치 래퍼 차선책은 [08 · 텔레메트리·감사·거버넌스](docs/08-telemetry-audit-governance.md) 참조.

## 강제의 현실

"유저가 못 바꾼다"는 **개발자가 비-admin이고 MDM이 root 경로를 소유할 때만** 성립합니다. 개발자가 admin이면 진짜 강제는 불가하며, *탐지·보고·재적용* 모델로 운영합니다([06](docs/06-no-mdm-fallback.md)). 자기보호형 root 데몬은 만들지 않습니다(멀웨어 탐지·유지보수 불가).

## 제안 (검토 중, 미적용)

운영 문서와 별개로, 강제·감사 문제를 근본적으로 푸는 방향 제안입니다. 아직 적용 대상이 아닙니다.

- [팀 단위 VM 중심 운영 모델](proposals/vm-centric-deployment.md) — 팀별 Ubuntu VM + 비-root + IaC 패키지로 MDM 없이 진짜 강제

## 제3자 구성요소

- [ECC](https://github.com/affaan-m/ECC) — 외부 MIT 라이선스 플러그인·rules installer로 연동하며, ECC 소스는 이 저장소에 벤더링하지 않습니다.
- [Karpathy-Inspired Claude Code Guidelines](https://github.com/multica-ai/andrej-karpathy-skills) — `CLAUDE.md`의 행동 지침 부분에 MIT 라이선스로 포함되어 있습니다.

저작권 및 라이선스 전문은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 참조하세요. 이 고지는 `UNLICENSED`인 clovi 자체 코드에 별도의 라이선스를 부여하지 않습니다.

## 개발

```bash
cd installer && npm test     # node --test (render·sign·paths·merge)
```
