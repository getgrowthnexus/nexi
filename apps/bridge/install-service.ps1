# Registers the Nexi bridge to start when you log in to Windows, and restart if it crashes.
# Run once from apps\bridge in PowerShell:  .\install-service.ps1
# Remove later with:  Unregister-ScheduledTask -TaskName "Nexi Bridge" -Confirm:$false

$ErrorActionPreference = "Stop"
$bridgeDir = $PSScriptRoot
$tsx = Join-Path $bridgeDir "node_modules\.bin\tsx.cmd"
$entry = Join-Path $bridgeDir "src\index.ts"
$log = Join-Path $bridgeDir "bridge.log"

if (-not (Test-Path (Join-Path $bridgeDir ".env"))) {
  throw "Create apps\bridge\.env first (copy .env.example and fill it in)."
}
if (-not (Test-Path $tsx)) {
  throw "Run 'pnpm install' in the repo first (tsx not found at $tsx)."
}

$cmd = "`"$tsx`" `"$entry`" >> `"$log`" 2>&1"
# The outer quotes matter: cmd /c strips the first and last quote of its command line, which would
# otherwise break the quoted tsx path (the task then exits with 0x1 and writes no log).
# conhost --headless: no console window (closing one would stop the bridge).
$action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless cmd.exe /c `"$cmd`"" -WorkingDirectory $bridgeDir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Days 0) -StartWhenAvailable

Register-ScheduledTask -TaskName "Nexi Bridge" -Action $action -Trigger $trigger -Settings $settings `
  -Description "Connects this PC to the Nexi dashboard on the VPS." -Force | Out-Null

Start-ScheduledTask -TaskName "Nexi Bridge"
Write-Host "Nexi Bridge installed and started. Log: $log"
