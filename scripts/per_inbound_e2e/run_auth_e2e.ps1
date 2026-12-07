# 认证端到端验证：真内核跑「按入站配用户名密码」生成的配置
#   用法： powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_auth_e2e.ps1
#          powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_auth_e2e.ps1 -Reverse
#   依赖： node/npm、python、sing-box.exe

param(
  [switch]$Reverse,
  [string]$SingBox = "E:\workspace\zxl_workspace\uif-build\sing-box.exe",
  [int]$AuthPort = 17990,
  [int]$OpenPort = 17991,
  [int]$FakeA = 9001,
  [int]$FakeB = 9002
)

$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent (Split-Path -Parent $here)
$tmp = Join-Path $here ".tmp"
$env:NODE_NO_WARNINGS = "1"

function Fail($msg) {
  Write-Host ("E2E FAIL: " + $msg) -ForegroundColor Red
  if (Test-Path (Join-Path $tmp "singbox.err.log")) {
    Write-Host "--- sing-box log tail ---"
    Get-Content (Join-Path $tmp "singbox.err.log") -ErrorAction SilentlyContinue | Select-Object -Last 12
  }
  exit 1
}

if (-not (Test-Path $SingBox)) { Fail ("找不到内核: " + $SingBox) }
New-Item -ItemType Directory -Path $tmp -Force | Out-Null

Write-Host "== 1/5 生成配置（jest 调真实 BuildCoreConfig） =="
Push-Location $root
$env:NODE_OPTIONS = "--openssl-legacy-provider"
$jestOut = (& npx jest tests/unit/template/per_inbound_auth_e2e.spec.js --silent 2>&1 | Out-String)
$jestCode = $LASTEXITCODE
Pop-Location
($jestOut -split "`n" | Select-String -Pattern "Tests:|PASS|FAIL") | ForEach-Object { Write-Host ("   " + $_.ToString().Trim()) }
if ($jestCode -ne 0) { Fail "配置生成失败" }

$src = Join-Path $tmp "auth.json"
if ($Reverse) { $src = Join-Path $tmp "noauth.json" }
if (-not (Test-Path $src)) { Fail ("缺少 " + $src) }

Write-Host "== 2/5 离线降级 =="
& node (Join-Path $here "offline_downshift.js") $src (Join-Path $tmp "run_auth.json")
if ($LASTEXITCODE -ne 0) { Fail "离线降级失败" }
$runConfig = Get-Content (Join-Path $tmp "run_auth.json") -Raw
Write-Host ("   配置里含 users: " + $runConfig.Contains('"users"'))

Write-Host "== 3/5 起假上游 与 内核 =="
$fakeProcA = Start-Process python -ArgumentList @((Join-Path $here "fake_proxy.py"), $FakeA, "MARKER_A") -PassThru -WindowStyle Hidden
$fakeProcB = Start-Process python -ArgumentList @((Join-Path $here "fake_proxy.py"), $FakeB, "MARKER_B") -PassThru -WindowStyle Hidden
$coreProc = Start-Process $SingBox -ArgumentList @("run", "-c", (Join-Path $tmp "run_auth.json")) -WorkingDirectory $tmp -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $tmp "singbox.out.log") -RedirectStandardError (Join-Path $tmp "singbox.err.log")
Start-Sleep -Seconds 5

$passed = $false
try {
  if ($coreProc.HasExited) { Fail "内核启动后立即退出" }

  Write-Host "== 4/5 打端口 =="
  $authURL = "http://127.0.0.1:" + $AuthPort
  $openURL = "http://127.0.0.1:" + $OpenPort
  $noAuthCode = ((curl.exe -s -o NUL -w "%{http_code}" -m 10 -x $authURL "http://1.1.1.1/x") | Out-String).Trim()
  $noAuthBody = ((curl.exe -s -m 10 -x $authURL "http://1.1.1.1/x") | Out-String).Trim()
  $goodBody = ((curl.exe -s -m 10 -x $authURL -U u1:p1 "http://1.1.1.1/x") | Out-String).Trim()
  $badCode = ((curl.exe -s -o NUL -w "%{http_code}" -m 10 -x $authURL -U u1:bad "http://1.1.1.1/x") | Out-String).Trim()
  $openBody = ((curl.exe -s -m 10 -x $openURL "http://1.1.1.1/x") | Out-String).Trim()

  Write-Host ("   " + $AuthPort + " 无凭据 => code=[" + $noAuthCode + "] body=[" + $noAuthBody + "]")
  Write-Host ("   " + $AuthPort + " u1:p1  => [" + $goodBody + "]")
  Write-Host ("   " + $AuthPort + " u1:bad => [" + $badCode + "]")
  Write-Host ("   " + $OpenPort + " 无凭据 => [" + $openBody + "]")

  Write-Host "== 5/5 判定 =="
  $markers = @("MARKER_A", "MARKER_B")
  if ($Reverse) {
    if ($noAuthCode -eq "407") { Fail "反向验证失败：空凭据的入口仍然要求认证" }
    if ($markers -notcontains $noAuthBody) { Fail ("反向验证失败：空凭据的入口没通（body [" + $noAuthBody + "]，code [" + $noAuthCode + "]）") }
    if ($markers -notcontains $openBody) { Fail ("反向验证：对照组 " + $OpenPort + " 没通（拿到 [" + $openBody + "]）") }
    Write-Host ("E2E OK（反向验证）：空凭据的入口不再要求认证（" + $AuthPort + " 无凭据直接拿到 " + $noAuthBody + "）") -ForegroundColor Green
  } else {
    if ($noAuthCode -ne "407") { Fail ("端口 " + $AuthPort + " 无凭据应得 407，实际 [" + $noAuthCode + "]") }
    if ($markers -notcontains $goodBody) { Fail ("端口 " + $AuthPort + " 带正确凭据应能通，实际 [" + $goodBody + "]") }
    if ($badCode -ne "407") { Fail ("端口 " + $AuthPort + " 错误密码应得 407，实际 [" + $badCode + "]") }
    if ($markers -notcontains $openBody) { Fail ("对照组端口 " + $OpenPort + " 应能直接通，实际 [" + $openBody + "]") }
    Write-Host ("E2E OK：认证生效（无凭据 " + $noAuthCode + "、正确凭据 " + $goodBody + "、错误密码 " + $badCode + "），未配认证的端口照常 " + $openBody) -ForegroundColor Green
  }
  $passed = $true
}
finally {
  foreach ($p in @($coreProc, $fakeProcA, $fakeProcB)) {
    if ($p -ne $null) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
}

if (-not $passed) { exit 1 }
exit 0
