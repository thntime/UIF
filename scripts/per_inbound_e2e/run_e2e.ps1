# 端到端验证：用真实内核跑「按入站绑定出口」生成的配置
#   用法： powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_e2e.ps1
#          powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_e2e.ps1 -Reverse
#   依赖： node/npm（已有）、python、sing-box.exe

param(
  [switch]$Reverse,
  [string]$SingBox = "E:\workspace\zxl_workspace\uif-build\sing-box.exe",
  [int]$FixedPort = 17898,
  [int]$AutoPort = 17897,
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
    Get-Content (Join-Path $tmp "singbox.err.log") -ErrorAction SilentlyContinue | Select-Object -Last 15
  }
  exit 1
}

if (-not (Test-Path $SingBox)) { Fail ("找不到内核: " + $SingBox) }
New-Item -ItemType Directory -Path $tmp -Force | Out-Null

Write-Host "== 1/5 生成配置（jest 调真实 BuildCoreConfig） =="
Push-Location $root
$env:NODE_OPTIONS = "--openssl-legacy-provider"
$jestOut = (& npx jest tests/unit/template/per_inbound_e2e.spec.js --silent 2>&1 | Out-String)
$jestCode = $LASTEXITCODE
Pop-Location
($jestOut -split "`n" | Select-String -Pattern "Tests:|Suites:|PASS|FAIL") | ForEach-Object { Write-Host ("   " + $_.ToString().Trim()) }
if ($jestCode -ne 0) { Fail "配置生成失败" }

$src = Join-Path $tmp "bound.json"
if ($Reverse) { $src = Join-Path $tmp "nobind.json" }
if (-not (Test-Path $src)) { Fail ("缺少 " + $src) }

Write-Host "== 2/5 离线降级（删掉需要联网下载的 rule_set） =="
& node (Join-Path $here "offline_downshift.js") $src (Join-Path $tmp "run.json")
if ($LASTEXITCODE -ne 0) { Fail "离线降级失败" }

$runConfig = Get-Content (Join-Path $tmp "run.json") -Raw
$hasBinding = $runConfig.Contains("Inbounds::")
Write-Host ("   配置里含入站绑定规则: " + $hasBinding)
if ($Reverse -and $hasBinding) { Fail "反向验证失败：配置里仍有绑定规则" }
if (-not $Reverse -and -not $hasBinding) { Fail "正常模式失败：配置里没有绑定规则" }

Write-Host "== 3/5 起假上游 与 内核 =="
$fakeProcA = Start-Process python -ArgumentList @((Join-Path $here "fake_proxy.py"), $FakeA, "MARKER_A") -PassThru -WindowStyle Hidden
$fakeProcB = Start-Process python -ArgumentList @((Join-Path $here "fake_proxy.py"), $FakeB, "MARKER_B") -PassThru -WindowStyle Hidden
$coreProc = Start-Process $SingBox -ArgumentList @("run", "-c", (Join-Path $tmp "run.json")) -WorkingDirectory $tmp -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $tmp "singbox.out.log") -RedirectStandardError (Join-Path $tmp "singbox.err.log")
Start-Sleep -Seconds 5

$passed = $false
try {
  if ($coreProc.HasExited) { Fail "内核启动后立即退出" }

  Write-Host "== 4/5 打两个端口 =="
  $fixed = ((curl.exe -s -m 10 -x ("http://127.0.0.1:" + $FixedPort) "http://1.1.1.1/x") | Out-String).Trim()
  $auto = ((curl.exe -s -m 10 -x ("http://127.0.0.1:" + $AutoPort) "http://1.1.1.1/x") | Out-String).Trim()

  Write-Host ("   端口 " + $FixedPort + " => [" + $fixed + "]")
  Write-Host ("   端口 " + $AutoPort + " => [" + $auto + "]")

  Write-Host "== 5/5 判定 =="
  if ($Reverse) {
    if (($fixed -ne "MARKER_A") -and ($fixed -ne "MARKER_B")) { Fail ("反向验证：端口 " + $FixedPort + " 没有正常代理（拿到 [" + $fixed + "]）") }
    if (($auto -ne "MARKER_A") -and ($auto -ne "MARKER_B")) { Fail ("反向验证：端口 " + $AutoPort + " 没有正常代理（拿到 [" + $auto + "]）") }
    Write-Host ("E2E OK（反向验证）：去掉绑定后端口 " + $FixedPort + " 走回了自动组，拿到 " + $fixed) -ForegroundColor Green
  } else {
    if ($fixed -ne "MARKER_B") { Fail ("端口 " + $FixedPort + " 应得 MARKER_B，实际 [" + $fixed + "]") }
    if (($auto -ne "MARKER_A") -and ($auto -ne "MARKER_B")) { Fail ("端口 " + $AutoPort + " 没有正常代理（拿到 [" + $auto + "]）") }
    Write-Host ("E2E OK：" + $FixedPort + " => " + $fixed + "（固定节点），" + $AutoPort + " => " + $auto + "（自动组）") -ForegroundColor Green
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
