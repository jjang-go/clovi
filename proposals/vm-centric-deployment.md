# [제안] 팀 단위 VM 중심 Claude Code 운영 모델

> **상태: 제안(Proposal) — 당장 적용 대상이 아님.**
> 현행 운영 문서(`docs/03~07`, per-PC 관리형 정책 + MDM/fallback)는 그대로 유효합니다.
> 본 문서는 "이런 전제로 가면 강제·감사 문제가 근본적으로 풀린다"는 **방향 제안**입니다.

## 1. 배경 — 현행 모델의 한계

현재는 개발자 각 PC에 harness를 설치하고 관리형 정책을 root 경로에 배포합니다. 하지만:

- 개발자가 PC의 **로컬 admin/root**인 경우가 많아(특히 WSL), root 소유 `managed-settings.json`을 직접 수정 가능 → **강제가 아니라 탐지·재적용(fallback)** 에 머무름.
- 자가치유(부팅/주기 재적용)는 **사후 교정**일 뿐, "수정 → 새 세션 시작 → 재적용 전까지 사용"이라는 **우회 구멍**이 존재. Claude Code는 세션 시작 시 정책을 로드하므로, 파일이 원복돼도 떠 있는 세션은 재시작 전까지 변조 상태 유지.
- OS가 Windows/macOS/WSL로 갈려 경로·배포 방식이 제각각(예: Windows는 settings=`ProgramData`, CLAUDE.md=`Program Files`로 경로마저 다름). MDM(Intune/Jamf)이 없으면 강제 수단도 부재.

결론: **사용자가 자기 머신의 root인 한, 로컬 정책 강제는 원천적으로 불가능**합니다.

## 2. 제안 — 팀 단위 격리 VM

| 항목 | 내용 |
|------|------|
| 형태 | 회사가 **팀 단위로 Ubuntu 24.04 VM** 제공 |
| 접근 | 해당 VM은 그 팀만 접속 |
| 프로비저닝 | 인프라팀이 **clovi-harness + 정책 + 유저 세팅을 마친 상태**로 제공 |
| 사용 | 팀원은 VM에 **로그인**해서 Claude 사용 |

### 핵심 통제 — 팀원은 비-root
이 모델의 사활은 **"팀원에게 무제한 root/sudo를 주지 않는다"** 에 달려 있습니다.

- 팀원이 비-root → `/etc/claude-code/managed-settings.json`을 **수정할 수단 자체가 없음** → 1절의 우회 구멍이 **원천 차단**. 자가치유가 아니라 **진짜 강제**가 성립(MDM 불필요).
- 인프라팀만 root → 정책·CLAUDE.md·감사 훅을 팀원이 제거/우회 불가.

### "apt 편의" 문제는 IaC로 해결
비-root로 두면 "필요한 패키지를 매번 설치 요청해야 하나?"라는 불편이 생기는데, 이를 **sudo가 아니라 IaC(Terraform/Ansible)** 로 푼다:

- 필요한 패키지를 **선언적 매니페스트**로 관리하고 인프라 파이프라인이 자동 설치.
- 패키지 추가 = **IaC repo에 MR** → 인프라 승인 + CI 적용(티켓 수동 요청 아님). 재현 가능·버전관리·감사 가능이라는 부수 이득.

| 패턴 | 방식 | 패키지 추가 흐름 |
|------|------|------------------|
| **A. 골든 이미지**(권장) | Packer/Terraform이 이미지에 패키지·harness·정책을 베이크 | 매니페스트 MR → 이미지 재빌드 → VM 교체 |
| **B. 인플레이스 수렴** | 실행 VM에 Ansible/Terraform이 패키지 목록을 주기 수렴 | 매니페스트 MR → 파이프라인이 적용 |

## 3. 프로비저닝 파이프라인에서 clovi-harness의 자리

```
Terraform/Ansible  (이미지 빌드 시, root 컨텍스트)
  ├─ apt install        : 선언된 패키지 + Claude Code
  ├─ npx @clovi/harness policy install   : /etc/claude-code 정책 배포
  ├─ 전사 CLAUDE.md 배포 (/etc/claude-code/CLAUDE.md)
  └─ /etc/skel 에 유저 스켈레톤 ~/.claude 세팅
        ↓
  팀원: 비-root 계정으로 로그인 → Claude 사용
```

- 정책 배포는 이미지 빌드 시 **1회(root)** 면 충분 — 개발자별 설치·MDM 등록 불필요.
- 보강: `chattr +i /etc/claude-code/managed-settings.json`로 실수성 변경까지 차단(범위 제한 sudo 환경에서는 해제 수단도 없음).

### 3.1 전 과정 IaC 자동화 (수동 손길 0)

VM 생성·구성·정책 배포·롤아웃을 **사람이 SSH로 만지지 않고** 코드로만 굴립니다. 모든 변경은 IaC repo의 MR → CI가 적용 → 결과가 재현·감사 가능.

**역할 분담 — 도구 경계를 명확히:**

| 도구 | 책임 범위 | 트리거 |
|------|-----------|--------|
| **Terraform** | VM **생성/삭제·스케일·네트워크·디스크·접근(보안그룹)** 등 인프라 수명주기. "인프라가 바뀔 때만" 손댄다 | `vm:` 사양 변경 시 |
| **Ansible** | VM **내부** — 패키지 설치, harness/정책 배포, CLAUDE.md, 계정/그룹/sudoers, `chattr` 등 모든 설치·세팅 수렴 | `packages:`/`harness:` 변경 시 |

> 원칙: **"인프라 변경 = Terraform, 설치·내부 세팅 변경 = Ansible."** 패키지 하나 추가 같은 흔한 변경은 Terraform을 건드리지 않고 Ansible 수렴만으로 끝나, VM 재생성 없이 빠르게 반영됩니다. VM 사양·대수 변경처럼 인프라 자체가 바뀔 때만 Terraform이 움직입니다.

**선언적 매니페스트(예시)** — 팀별 VM 사양(Terraform 입력)·패키지·정책(Ansible 입력)을 한 곳에서 관리:

```yaml
# teams/backend.yml  (IaC repo)
team: backend
vm:
  image: ubuntu-24.04
  size: 4vcpu-16gb
  members_group: backend   # 이 그룹만 SSH 허용, 전원 비-root
packages:                   # 패키지 추가 = 이 목록에 한 줄 + MR
  - build-essential
  - python3.12
  - postgresql-client
harness:
  policy_version: "2026.06.0"
  shared_key_secret: "vault://claude/backend"   # root만 읽는 시크릿 참조
```

**파이프라인(GitLab CI 예시)** — 변경된 부분만 해당 도구가 돌도록 분기:

```
on MR to teams/*.yml:
  # 인프라 사양(vm:)이 바뀐 경우에만
  terraform-apply : VM 생성/교체·네트워크·디스크·접근그룹  (인프라 수명주기)
  # 패키지/정책(packages:, harness:)이 바뀐 경우
  ansible-converge: 대상 VM에 SSH 수렴 → apt 설치·policy install·
                    CLAUDE.md·계정/sudoers·chattr  (내부 세팅, VM 재생성 없음)
```

- 흔한 변경(패키지 추가, 정책 버전 갱신)은 **Ansible 수렴만** → 빠르고 무중단.
- VM 사양·대수 변경처럼 **인프라가 바뀔 때만 Terraform** 이 VM을 새로 세움(필요 시 블루/그린).
- (선택) 부팅 속도를 위해 자주 안 바뀌는 패키지는 Packer 골든 이미지에 미리 구워두고, 가변 세팅만 Ansible로 수렴하는 하이브리드도 가능.

**프로비저닝 플레이북이 보장하는 것(멱등):**

```yaml
# ansible: provision-claude.yml (root)
- apt: name="{{ packages }}" state=present
- command: npx @clovi/harness policy install --config /opt/clovi/{{ team }}.config.json
- copy: { src: company-claude.md, dest: /etc/claude-code/CLAUDE.md, owner: root, mode: "0644" }
- file: { path: /etc/skel/.claude, state: directory }      # 신규 유저 스켈레톤
- user: { name: "{{ item }}", groups: "{{ team }}", append: yes }   # 전원 비-root
  loop: "{{ members }}"
- copy: { dest: /etc/sudoers.d/team, content: "%{{ team }} ALL=(root) NOPASSWD: /usr/bin/apt, /usr/bin/apt-get" }
- command: chattr +i /etc/claude-code/managed-settings.json
```

> 핵심: **패키지 추가도, 정책 갱신도, 키 로테이션도 전부 "매니페스트 수정 → MR → CI" 한 경로**. 운영자가 VM에 직접 들어가 손대는 일이 없으므로 드리프트·휴먼에러가 구조적으로 줄고, 누가 무엇을 바꿨는지 git 이력에 남습니다.

### 3.2 인프라 타깃 — VMware vSphere 또는 OpenStack

온프레미스 사설 클라우드(둘 중 택1)를 가정합니다. 바뀌는 건 **프로비저닝 레이어뿐**이고, 게스트(Ubuntu 24.04) 위의 harness·정책·감사 설계는 어느 쪽이든 동일합니다.

| 레이어 | VMware vSphere | OpenStack |
|--------|----------------|-----------|
| Terraform provider | `hashicorp/vsphere` | `terraform-provider-openstack` |
| 베이스 이미지 | vSphere 템플릿(OVA/Template) | Glance 이미지 |
| 이미지 빌드(Packer) | `vsphere-iso` / `vsphere-clone` | `openstack` 빌더 → Glance 등록 |
| 네트워크·접근 | 포트그룹 + 방화벽/NSX | Neutron + 보안그룹 |

- 양쪽 모두 Terraform·Packer·Ansible **1급 지원** → 모델 그대로 성립(공용 클라우드 전용 구성 없음).
- 팀 매니페스트(`teams/*.yml`)는 **provider-agnostic**로 유지하고 `vm:` 블록을 선택한 백엔드의 **Terraform 모듈**에 매핑. → 나중에 vSphere↔OpenStack을 바꿔도 매니페스트·Ansible·정책·감사는 불변, **Terraform 모듈만 교체**.
- Ansible/harness/감사 레이어는 **하이퍼바이저와 무관** → 강제·감사 동작은 인프라 선택과 독립.

## 4. 인증·과금 귀속

- **팀/VM 공용 키**(root 소유 env에 보관, 팀원은 못 읽게).
- 사용량·비용 귀속은 **감사 훅의 Linux 로그인 사용자(`user`) + VM 호스트명(`host`=팀)** 라벨로 OTEL/Grafana에서 분리 집계.
- (선택) 더 엄밀한 per-user 비용 추적이 필요하면 팀원별 로그인/키 방식으로 확장 가능(세팅 복잡도 증가).

## 5. 감사(governance #5)가 신뢰 가능해짐

- 팀원이 비-root라 **감사 훅을 떼거나 우회 불가** → 기록 누락 위험 제거.
- 공유 VM의 multi-user 환경에서 **Linux 사용자 = per-developer 귀속**, **호스트명 = per-team 귀속**이 자연스럽게 성립(현행 audit 훅이 이미 `user`/`host` 수집).
- 훅을 사용자가 못 떼므로, 필요시 PreToolUse를 **순수 감사 → 차단형(enforcement)** 으로 격상하는 선택지도 열림.

## 6. 트레이드오프 / 고려사항

- **패키지 즉시성**: 자가 apt 대비 IaC는 약간의 파이프라인 대기. MR 자동 적용으로 체감 최소화 필요.
- **자원 공유**: 한 VM에 여러 팀원 → CPU/RAM 사이징, 동시 세션 부하 고려.
- **공용 키 비용 귀속**: 키가 공유라 비용 분리는 라벨 기반(완벽한 청구 분리는 아님).
- **VM 접근통제**: 팀별 SSH/계정 격리, 오프보딩 시 계정 회수(인프라 책임).
- **오프라인/외부 작업**: VM 접속 전제라 네트워크 단절 시 사용 제약.
- **잔여 PC**: VM에 못 담는 예외(타사 OS 로컬 작업 등)는 기존 `docs/06`(fallback)·`docs/07`(MDM) 경로를 유지.

## 7. 현행 대비 비교

| 관점 | 현행(per-PC) | 제안(팀 VM) |
|------|-------------|-------------|
| 강제 가능성 | MDM 없으면 탐지·재적용뿐(우회 구멍) | **비-root면 진짜 강제** |
| OS 복잡도 | Win/macOS/WSL 경로 분기 | **Ubuntu 24.04 단일** |
| 배포 | 개발자별 설치 + (이상적으로)MDM | **이미지 1회 프로비저닝** |
| 감사 신뢰성 | 훅 제거 가능 | **훅 제거 불가, user/host 귀속** |
| 패키지 | 개발자 자가 설치 | IaC 선언·자동(재현·감사 가능) |
| 비용 귀속 | per-PC | 공용 키 + 라벨(or per-user 확장) |

## 8. 다음 단계(채택 시)

1. 비-root + 패키지 IaC 매니페스트 표준 정의.
2. 골든 이미지 빌드 파이프라인(Packer/Terraform)에 harness `policy install` 단계 편입.
3. 공용 키 보관·로테이션 정책, VM 접근통제/오프보딩 절차.
4. Grafana 귀속 대시보드(팀=호스트, 개발자=user) 구성.
5. 운영 문서화 및 기존 06/07을 "잔여 PC 예외"로 재배치.
