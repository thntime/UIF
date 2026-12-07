# 组装镜像构建上下文并推到构建机上构建
#   用法： powershell -ExecutionPolicy Bypass -File scripts/per_inbound_e2e/build_image.ps1
#   前置： 仓库根目录已有 dist/（npm run build:stage）、uif-build 里有官方 26.03.11 linux 包
param(
  [string]$BuildHost = "root@192.168.31.32",
  [string]$Tag = "thntime/uif:26.03.11-perin",
  [string]$KitDir = "E:\workspace\zxl_workspace\uif-build",
  [string]$Version = "26.03.11"
)

$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent (Split-Path -Parent $here)
$stage = Join-Path $here ".tmp\image"

function Fail($msg) {
  Write-Host ("BUILD FAIL: " + $msg) -ForegroundColor Red
  exit 1
}

$dist = Join-Path $root "dist"
$bin = Join-Path $KitDir ("uif-linux-amd64\uif")
$verFile = Join-Path $KitDir ("uif-linux-amd64\version\uif.txt")
$dockerfile = Join-Path $root "uifd\Dockerfile.local"

foreach ($p in @($dist, $bin, $verFile, $dockerfile)) {
  if (-not (Test-Path $p)) { Fail ("缺少 " + $p) }
}

Write-Host "== 1/3 组装构建上下文 =="
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item $dist -Destination (Join-Path $stage "dist") -Recurse -Force
Copy-Item $bin -Destination (Join-Path $stage "uif") -Force
Copy-Item $verFile -Destination (Join-Path $stage "uif.txt") -Force
Copy-Item (Join-Path $KitDir "uif-linux-amd64\uifd") -Destination (Join-Path $stage "uifd") -Recurse -Force
Copy-Item $dockerfile -Destination (Join-Path $stage "Dockerfile") -Force
$size = (Get-ChildItem $stage -Recurse -File | Measure-Object -Property Length -Sum).Sum
Write-Host ("   上下文: " + $stage + "  约 " + [math]::Round($size / 1MB, 1) + " MB")

Write-Host "== 2/3 传到构建机 =="
& ssh $BuildHost "rm -rf /tmp/uifimg && mkdir -p /tmp/uifimg"
if ($LASTEXITCODE -ne 0) { Fail "构建机不可达" }
$remote = $BuildHost + ":/tmp/uifimg"
& scp -r (Join-Path $stage "*") $remote | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "scp 失败" }

Write-Host "== 2.5/3 从现网容器取能跑的内核 =="
# 基础镜像自带的 cores/1.12.13/sing-box 在构建机上会 SIGSEGV，必须用现网容器里那个
& ssh $BuildHost "docker cp uif:/usr/bin/uif/cores/1.12.13/sing-box /tmp/uifimg/core && chmod 755 /tmp/uifimg/core && ls -l /tmp/uifimg/core"
if ($LASTEXITCODE -ne 0) { Fail "从现网容器取内核失败" }

Write-Host "== 3/3 docker build =="
& ssh $BuildHost ("cd /tmp/uifimg && docker build --network=none -t " + $Tag + " .")
if ($LASTEXITCODE -ne 0) { Fail "docker build 失败" }

Write-Host ("BUILD OK: " + $Tag) -ForegroundColor Green
exit 0
