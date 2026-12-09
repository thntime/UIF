# 端到端验证「Gemini 自动优选」：真 sing-box 内核 + 两个可控延迟假上游
#   正常模式： powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_gemini_e2e.ps1
#   反向验证： powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/run_gemini_e2e.ps1 -Reverse
#   依赖：node/npm、python、sing-box.exe
#
# 三个入口：
#   18097 跟随全局（全局手动固定 nodeA）      -> 期望 MARKER_A
#   18098 绑定 Gemini 自动优选               -> 期望 MARKER_B；nodeB 在 Gemini 地址上变慢后自动切到 A
#   18099 固定 nodeB                         -> 期望始终 MARKER_B，证明没跟着漂移
#
# 切换靠内核自己的复测周期（运行副本把 interval 压到 1 分钟），不是靠外部重启。

param(
  [switch]$Reverse,
  [string]$SingBox = "E:\workspace\zxl_workspace\uif-build\sing-box.exe",
  [int]$GlobalPort = 18097,
  [int]$GeminiPort = 18098,
  [int]$FixedPort = 18099,
  [int]$FakeA = 9011,
  [int]$FakeB = 9012,
  [int]$ApiPort = 19191,
  [int]$RetestWait = 75
)

$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent (Split-Path -Parent $here)
$tmp = Join-Path $here ".tmp"
$profilePath = Join-Path $tmp "gemini_profile.json"
$env:NODE_NO_WARNINGS = "1"

function Fail($msg) {
  Write-Host ("E2E FAIL: " + $msg) -ForegroundColor Red
  Dump-Proxies "fail"
  foreach ($log in @("gemini.err.log", "gemini.out.log")) {
    $p = Join-Path $tmp $log
    if (Test-Path $p) {
      Write-Host ("--- " + $log + " tail ---")
      Get-Content $p -ErrorAction SilentlyContinue | Select-Object -Last 20
    }
  }
  exit 1
}

function Set-Profile($generalA, $generalB, $geminiA, $geminiB) {
  $profile = [ordered]@{
    general = [ordered]@{ "$FakeA" = $generalA; "$FakeB" = $generalB }
    gemini  = [ordered]@{ "$FakeA" = $geminiA; "$FakeB" = $geminiB }
  }
  $json = $profile | ConvertTo-Json -Depth 5
  # 不写 BOM，避免下游解析失败
  [System.IO.File]::WriteAllText($profilePath, $json, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host ("   延迟档位 general[A=" + $generalA + " B=" + $generalB + "] gemini[A=" + $geminiA + " B=" + $geminiB + "]")
}

function Get-Proxies {
  $raw = & curl.exe -s -m 10 ("http://127.0.0.1:" + $ApiPort + "/proxies")
  try { return (($raw | Out-String) | ConvertFrom-Json) } catch { return $null }
}

function Dump-Proxies($name) {
  $out = Join-Path $tmp ("proxies_" + $name + ".json")
  & curl.exe -s -m 10 ("http://127.0.0.1:" + $ApiPort + "/proxies") -o $out
  Write-Host ("   节点快照 -> " + $out)
}

function Hit($port, $target) {
  $out = & curl.exe -s -m 10 -x ("http://127.0.0.1:" + $port) $target
  return (($out | Out-String).Trim())
}

function Wait-GroupSelected {
  for ($i = 0; $i -lt 25; $i++) {
    $p = Get-Proxies
    if ($p -ne $null -and $p.proxies.autoSelete.now -ne "" -and $p.proxies.geminiAutoSelete.now -ne "") {
      Write-Host ("   两组已完成首轮测速：autoSelete -> " + $p.proxies.autoSelete.now + "，geminiAutoSelete -> " + $p.proxies.geminiAutoSelete.now)
      return
    }
    Start-Sleep -Seconds 1
  }
  Fail "等待两组首轮测速超时"
}

if (-not (Test-Path $SingBox)) { Fail ("找不到内核: " + $SingBox) }
New-Item -ItemType Directory -Path $tmp -Force | Out-Null

Write-Host "== 1/6 生成配置（jest 调真实 BuildCoreConfig） =="
Push-Location $root
$env:NODE_OPTIONS = "--openssl-legacy-provider"
$jestOut = (& npx jest tests/unit/template/gemini_e2e.spec.js --silent 2>&1 | Out-String)
$jestCode = $LASTEXITCODE
Pop-Location
($jestOut -split "`n" | Select-String -Pattern "Tests:|Suites:|PASS|FAIL") | ForEach-Object { Write-Host ("   " + $_.ToString().Trim()) }
if ($jestCode -ne 0) { Fail "配置生成失败" }

Write-Host "== 2/6 生成运行配置（先校验真实 Gemini 地址，再换成本地探针） =="
$prepareArgs = @((Join-Path $here "prepare_gemini_run.js"), (Join-Path $tmp "gemini.json"), (Join-Path $tmp "run_gemini.json"))
if ($Reverse) { $prepareArgs += "--reverse" }
$prepareOut = (& node @prepareArgs 2>&1 | Out-String)
Write-Host ($prepareOut.Trim())
if ($LASTEXITCODE -ne 0) { Fail "运行配置生成失败" }

Write-Host "== 3/6 起假上游与内核 =="
Set-Profile 10 500 500 10
$fakeProcA = Start-Process python -ArgumentList @((Join-Path $here "fake_delay_proxy.py"), $FakeA, "MARKER_A", $profilePath) -PassThru -WindowStyle Hidden
$fakeProcB = Start-Process python -ArgumentList @((Join-Path $here "fake_delay_proxy.py"), $FakeB, "MARKER_B", $profilePath) -PassThru -WindowStyle Hidden
$coreProc = Start-Process $SingBox -ArgumentList @("run", "-c", (Join-Path $tmp "run_gemini.json")) -WorkingDirectory $tmp -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $tmp "gemini.out.log") -RedirectStandardError (Join-Path $tmp "gemini.err.log")
Start-Sleep -Seconds 4

$passed = $false
try {
  if ($coreProc.HasExited) { Fail "内核启动后立即退出" }

  Write-Host "== 4/6 等首轮测速完成，再把全局固定到 nodeA =="
  Wait-GroupSelected
  $putBody = Join-Path $tmp "put_nodeA.json"
  '{"name":"nodeA"}' | Set-Content -Path $putBody -Encoding ASCII
  & curl.exe -s -m 10 -X PUT -H "Content-Type: application/json" --data-binary ("@" + $putBody) ("http://127.0.0.1:" + $ApiPort + "/proxies/proxy") | Out-Null
  Dump-Proxies "step4"

  $global = Hit $GlobalPort "http://192.0.2.10/data"
  $gemini = Hit $GeminiPort "http://192.0.2.10/data"
  $fixed = Hit $FixedPort "http://192.0.2.10/data"
  Write-Host ("   跟随全局 端口 " + $GlobalPort + " => [" + $global + "]（期望 MARKER_A）")
  Write-Host ("   Gemini   端口 " + $GeminiPort + " => [" + $gemini + "]（期望 MARKER_B）")
  Write-Host ("   固定节点 端口 " + $FixedPort + " => [" + $fixed + "]（期望 MARKER_B）")

  if ($global -ne "MARKER_A") { Fail ("跟随全局的入口应得 MARKER_A，实际 [" + $global + "]") }
  if ($gemini -ne "MARKER_B") { Fail ("Gemini 入口应得 MARKER_B，实际 [" + $gemini + "]") }
  if ($fixed -ne "MARKER_B") { Fail ("固定节点入口应得 MARKER_B，实际 [" + $fixed + "]") }

  Write-Host "== 5/6 让 nodeB 在 Gemini 地址上变慢，等内核自己复测切换 =="
  Set-Profile 500 10 10 500
  Write-Host ("   等待 " + $RetestWait + " 秒（复测周期 1 分钟）…")
  Start-Sleep -Seconds $RetestWait
  Dump-Proxies "step5"

  $geminiAfter = Hit $GeminiPort "http://192.0.2.10/data"
  $fixedAfter = Hit $FixedPort "http://192.0.2.10/data"
  Write-Host ("   Gemini   端口 " + $GeminiPort + " => [" + $geminiAfter + "]（期望自动切到 MARKER_A）")
  Write-Host ("   固定节点 端口 " + $FixedPort + " => [" + $fixedAfter + "]（期望仍 MARKER_B，不漂移）")

  if ($geminiAfter -ne "MARKER_A") { Fail ("nodeB 变慢后 Gemini 入口应切到 MARKER_A，实际 [" + $geminiAfter + "]") }
  if ($fixedAfter -ne "MARKER_B") { Fail ("固定 nodeB 的入口不该漂移，实际 [" + $fixedAfter + "]") }

  Write-Host "== 6/6 判定 =="
  Write-Host ("E2E OK：Gemini 组独立优选（先 B 后自动切 A），固定节点入口未漂移，通用组与 Gemini 组互不影响") -ForegroundColor Green
  $passed = $true
}
finally {
  foreach ($p in @($coreProc, $fakeProcA, $fakeProcB)) {
    if ($p -ne $null) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
}

if (-not $passed) { exit 1 }
exit 0
