# Story Writer 停止脚本：双击根目录的 stop.cmd 即可
param([switch]$Quiet)
$root = Split-Path -Parent $PSScriptRoot

# 1) 占用开发端口的进程（后端 8787、网页 5173）
$pids = @(Get-NetTCPConnection -State Listen -LocalPort 8787, 5173 -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess)

# 2) 本项目的 npm run dev 进程（concurrently / tsx watch / vite），只认命令行里带本项目路径的 node
$pattern = [regex]::Escape($root)
$pids += @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match $pattern -and $_.CommandLine -match 'concurrently|tsx|vite' } |
    Select-Object -ExpandProperty ProcessId)

$pids = $pids | Where-Object { $_ -and $_ -ne $PID } | Sort-Object -Unique
foreach ($p in $pids) {
  # /T 连同子进程一起结束
  taskkill /PID $p /T /F 2>$null | Out-Null
}

# 3) 清掉 vite 的锁文件，下次能正常启动
$lockDir = Join-Path $root 'apps\web\node_modules\.vite\lock'
if (Test-Path $lockDir) { Remove-Item (Join-Path $lockDir '*.json') -Force -ErrorAction SilentlyContinue }

if (-not $Quiet) {
  if ($pids) { Write-Host "Story Writer 已停止（结束了 $(@($pids).Count) 个进程）。" -ForegroundColor Green }
  else { Write-Host 'Story Writer 没有在运行。' -ForegroundColor Yellow }
  Start-Sleep -Seconds 2
}
