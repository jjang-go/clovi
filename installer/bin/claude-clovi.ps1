# claude-clovi.ps1 — clovi 런치 래퍼 (Windows).
# bash 래퍼(claude-clovi)의 Windows 등가물. host.name/system.user 를
# OTEL_RESOURCE_ATTRIBUTES 에 동적 주입한 뒤 real claude 를 호출한다.
# 어떤 단계가 실패해도 claude 실행 자체는 막지 않는다.
$ErrorActionPreference = 'Continue'

# 동적 신원 (best-effort)
$h = if ($env:COMPUTERNAME) { $env:COMPUTERNAME } else { [System.Net.Dns]::GetHostName() }
$u = if ($env:USERNAME) { $env:USERNAME } else { 'unknown' }
$attrs = "host.name=$h,system.user=$u"
if ($env:OTEL_RESOURCE_ATTRIBUTES) { $attrs = "$($env:OTEL_RESOURCE_ATTRIBUTES),$attrs" }
$env:OTEL_RESOURCE_ATTRIBUTES = $attrs

# real claude 탐색 (-CommandType Application → .ps1 자신을 잡지 않아 재귀 안전)
$real = $env:CLOVI_REAL_CLAUDE
if (-not $real) {
  $cmd = Get-Command claude -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { $real = $cmd.Source }
}
if (-not $real) {
  Write-Error "claude-clovi: real 'claude' not found on PATH"
  exit 127
}

& $real @args
exit $LASTEXITCODE
