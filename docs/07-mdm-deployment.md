# 07 · MDM 배포 프로파일 (Intune / Jamf / WSL)

[03 · 관리형 정책 배포](03-managed-policy.md)가 "`policy install`을 root 잡으로 돌린다"는 **개념**이라면, 이 문서는 **플랫폼별 구체 배포 레시피**입니다. IT가 Intune/Jamf를 활성화하면 그대로 적용할 수 있도록 미리 준비해 둡니다. (현재 clovi은 MDM 미등록 → [06 · fallback](06-no-mdm-fallback.md)으로 운영 중)

> ⚠️ **원격관리 조직 주의:** 머신이 Anthropic Console 원격관리 정책을 받는 경우, 여기서 배포하는 로컬 `managed-settings.json` 은 **적용되지 않습니다**(원격 정책이 managed 슬롯을 차지). 실측 결과·차선책(OS-env)·비-root 강제 모델은 [08 · 텔레메트리·감사·거버넌스](08-telemetry-audit-governance.md) 참조.

## 강제가 성립하는 3가지 전제

진짜 "유저가 못 바꾼다"는 아래가 **모두** 충족될 때만 성립합니다.

1. **개발자 = 표준 사용자(비-admin)** — root/관리자면 managed 파일을 직접 편집 가능.
2. **MDM이 root 권한으로 root 경로에 배포** — 사용자 쓰기 불가 위치.
3. **주기 재적용(self-heal)** — 드리프트 시 MDM이 되돌림. `policy verify --reapply` 활용.

하나라도 빠지면 강제가 아니라 **탐지·재적용 fallback**입니다([06](06-no-mdm-fallback.md)).

## 경로 주의 (settings ≠ CLAUDE.md)

| OS | managed-settings.json | 전사 CLAUDE.md |
|---|---|---|
| Linux/WSL | `/etc/claude-code/` | `/etc/claude-code/` |
| macOS | `/Library/Application Support/ClaudeCode/` | `/Library/Application Support/ClaudeCode/` |
| Windows | `C:\ProgramData\ClaudeCode\` | **`C:\Program Files\ClaudeCode\`** |

> ⚠️ Windows만 settings(`ProgramData`)와 CLAUDE.md(`Program Files`) 경로가 **다릅니다**. 배포 스크립트에서 혼동 주의.

---

## Windows — Microsoft Intune

### 방법 A. Win32 앱 (권장)
1. `npx @clovi/harness policy install`을 실행하는 래퍼 스크립트를 `.intunewin`으로 패키징.
2. Intune > 앱 > Windows 앱(Win32)로 업로드, **설치 동작 = System** 컨텍스트.
3. 설치 명령: `powershell -ExecutionPolicy Bypass -File install-policy.ps1`
4. 탐지 규칙: `C:\ProgramData\ClaudeCode\managed-settings.json` 존재 + `_cloviPolicyVersion` 일치.

### 방법 B. 프로액티브 리메디에이션 (드리프트 자가치유)
Intune > 보고 > Endpoint analytics > Proactive remediations:
- **Detection 스크립트**: `policy status`로 버전/드리프트 확인, 불일치 시 exit 1.
- **Remediation 스크립트**: `policy install`(또는 서명 번들 `verify --reapply`)로 재배포.
- 일정: 매일. → 사용자가 지워도 다음 주기에 복구.

### 비-admin 강제
Intune 구성 프로파일로 사용자를 **표준 사용자**로 유지(로컬 Administrators 그룹 관리). 표준 사용자는 `C:\ProgramData\ClaudeCode\`·`C:\Program Files\ClaudeCode\`에 쓸 수 없음.

---

## macOS — Jamf Pro

1. **배포물 준비**: 서명된 `managed-settings.json`(+ `CLAUDE.md`)를 패키지(`.pkg`)로 빌드하거나, `policy install`을 실행하는 스크립트를 Jamf Script로 등록.
2. **Jamf Policy**: 트리거 = `recurring check-in`(또는 enrollment), 빈도 = `Once per day`. 스크립트를 **root**로 실행 → `/Library/Application Support/ClaudeCode/`에 배포.
3. **자가치유**: 동일 정책이 주기적으로 재적용되어 사용자가 지운 파일을 복구.
4. **비-admin**: 사용자 계정을 표준 권한으로. `/Library/Application Support/`는 표준 사용자 쓰기 불가.

> Configuration Profile(`.mobileconfig`)로 직접 managed-settings를 푸시하는 방식도 가능하나, 본 정책은 JSON 파일 배포가 단순하고 서명 검증과 잘 맞습니다.

---

## Linux / WSL

### 순수 Linux 워크스테이션
Ansible/MDM이 root로 `/etc/claude-code/`에 배포 + cron/systemd timer로 주기 `verify --reapply`. 표준적이고 가장 깔끔.

### WSL — 별도 난점
Windows MDM(Intune)은 **WSL 게스트 내부에 직접 닿지 못합니다.** 두 가지 경로:

1. **Windows 로그온 스크립트 → WSL 주입 (권장)**
   Intune이 호스트 Windows에 배포한 스크립트가 WSL 안으로 파일을 씁니다.
   ```powershell
   wsl -d <distro> -u root -- mkdir -p /etc/claude-code
   wsl -d <distro> -u root -- cp /mnt/c/ProgramData/ClaudeCode/managed-settings.json /etc/claude-code/
   ```
2. **WSL 부트스트랩 스크립트**: 사내 표준 WSL 이미지에 `policy install`을 포함.

> **한계**: WSL 내부에서 개발자가 보통 `sudo` 가능 → root 경로 강제가 약합니다. WSL은 **fallback(탐지·재적용·SessionStart 알림) 의존도를 높게** 두는 것이 현실적입니다.

---

## 런치 래퍼 배포 (host/user 라벨)

> **(선택)** 대시보드에서 **서버·사용자별 필터**가 필요할 때만 배포합니다. 정책 강제와는 무관한 보강 레이어입니다.

위까지는 **정책 파일**(managed-settings.json) 배포입니다. 정책은 정적·서명 대상이라 네이티브 OTEL exporter를 설정하지만, **서버별·OS사용자별 조회에 필요한 동적 속성은 담을 수 없습니다**:

- `host.name` = 서버 호스트명 (머신마다 다름)
- `system.user` = claude를 실행한 OS 사용자(root 등, 실행 시점에만 확정)

이 둘은 **런치 래퍼**가 실행 시점에 계산해 `OTEL_RESOURCE_ATTRIBUTES`로 주입합니다. Collector가 resource 속성을 메트릭 라벨로 승격(`resource_to_telemetry_conversion`)하므로, Grafana에서 `host_name`/`system_user` 라벨로 서버·사용자별 필터가 가능해집니다. **정책 = enforcement 레이어, 래퍼 = 동적 enrichment 레이어**로 둘은 상호보완입니다.

### 배포물
| 플랫폼 | 파일 | 배포 위치(권장) |
|---|---|---|
| Linux / WSL / macOS | `installer/bin/claude-clovi` (bash) | `/usr/local/bin/claude-clovi` (+`chmod +x`) |
| Windows | `installer/bin/claude-clovi.ps1` (PowerShell) | `C:\Program Files\ClaudeCode\claude-clovi.ps1` |

래퍼는 별도 이름(`claude-clovi`)이라 real `claude`를 `command -v`/`Get-Command -CommandType Application`으로 안전하게 찾습니다(재귀 없음). 어느 단계가 실패해도 claude 실행은 막지 않습니다.

### Linux / WSL / macOS
Ansible/MDM/Jamf 스크립트가 root로 `/usr/local/bin`에 복사 + 실행권한:
```bash
install -m 0755 claude-clovi /usr/local/bin/claude-clovi
```
사용자는 `claude` 대신 `claude-clovi`을 실행합니다. 투명 전환이 필요하면 사내 표준 shell rc에 alias를 둡니다:
```bash
alias claude='claude-clovi'   # /etc/profile.d/clovi.sh 등 전사 배포
```

### Windows — Intune
PowerShell 래퍼를 `C:\Program Files\ClaudeCode\`(표준 사용자 쓰기 불가)에 배포하고, 전사 PowerShell 프로파일 또는 함수로 매핑:
```powershell
# AllUsersAllHosts 프로파일에 추가 → 모든 세션에서 claude 가 래퍼를 거침
function claude { & 'C:\Program Files\ClaudeCode\claude-clovi.ps1' @args }
```
WSL을 쓰는 개발자는 게스트 내부에서 bash 래퍼(`/usr/local/bin/claude-clovi`)를 사용합니다 — Windows 래퍼는 호스트 PowerShell 세션용입니다.

### 투명 배포 vs 별도 이름
- **별도 이름(`claude-clovi`)**: 단순·안전(재귀 없음). 사용자 습관 변경 필요.
- **alias/함수로 `claude` 그림자화**: 사용자 무변경. real 바이너리 탐색이 alias를 타지 않도록 위 방식(절대경로 호출)을 사용하세요.

---

## 서명 배포 (권장)

IT는 [04 · 정책 서명](04-policy-signing.md)으로 만든 **서명 번들**을 함께 배포합니다. 설치 측에 신뢰 공개키가 있으면 `policy install`/`verify`가 서명을 검증하므로, 배포 경로 위변조를 탐지할 수 있습니다.

## 배포 체크리스트

- [ ] 사용자 계정 비-admin 적용 (Windows 로컬 Administrators / macOS admin 제외)
- [ ] managed-settings.json + CLAUDE.md를 OS별 정확한 경로에 배포 (Windows 경로 차이 주의)
- [ ] 주기 재적용 잡 등록 (Intune Proactive Remediation / Jamf recurring / systemd timer)
- [ ] 런치 래퍼(`claude-clovi`/`.ps1`) 배포 + PATH/alias 등록 (서버·사용자별 라벨 수집용)
- [ ] 서명 번들 + 신뢰 공개키 배포
- [ ] `policy status`/`doctor`로 버전·드리프트 모니터링
- [ ] WSL은 fallback 의존도 명시
