# Story Writer 启动脚本：双击根目录的 start.cmd 即可
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$Host.UI.RawUI.WindowTitle = 'Story Writer'
$url = 'http://127.0.0.1:5173/'

function Test-Port([int]$port) {
  [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}

# 已经在运行：直接打开浏览器
if ((Test-Port 8787) -and (Test-Port 5173)) {
  Write-Host '已经在运行了，正在打开浏览器……' -ForegroundColor Green
  Start-Process $url
  Start-Sleep -Seconds 2
  exit 0
}

# 只剩一半在运行（上次没关干净）：先停掉
if ((Test-Port 8787) -or (Test-Port 5173)) {
  Write-Host '发现上次没关干净的进程，先停止……' -ForegroundColor Yellow
  & (Join-Path $PSScriptRoot 'stop.ps1') -Quiet
}

# 清掉 vite 残留的锁文件（上次异常退出或重启电脑后，旧 PID 可能被别的程序占用，vite 会误以为还在运行）
$lockDir = Join-Path $root 'apps\web\node_modules\.vite\lock'
if (Test-Path $lockDir) { Remove-Item (Join-Path $lockDir '*.json') -Force -ErrorAction SilentlyContinue }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '没有找到 Node.js，请先安装 Node 24 或更新版本：https://nodejs.org' -ForegroundColor Red
  Read-Host '按回车关闭'
  exit 1
}
if (-not (Test-Path (Join-Path $root 'node_modules'))) {
  Write-Host '第一次运行，正在安装依赖（npm install）……' -ForegroundColor Cyan
  npm install
  if ($LASTEXITCODE -ne 0) { Read-Host '安装失败，按回车关闭'; exit 1 }
}

# 等网页准备好后自动打开浏览器
Start-Job -ScriptBlock {
  param($url)
  for ($i = 0; $i -lt 120; $i++) {
    if (Get-NetTCPConnection -State Listen -LocalPort 5173 -ErrorAction SilentlyContinue) {
      Start-Sleep -Milliseconds 800
      Start-Process $url
      return
    }
    Start-Sleep -Milliseconds 500
  }
} -ArgumentList $url | Out-Null

Write-Host '正在启动 Story Writer……（关闭这个窗口或运行 stop.cmd 即可停止）' -ForegroundColor Cyan
npm run dev
Write-Host ''
Write-Host 'Story Writer 已停止。' -ForegroundColor Yellow
Read-Host '按回车关闭'
