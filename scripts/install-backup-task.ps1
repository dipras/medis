$ErrorActionPreference = 'Stop'
$MedisRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$MedisShell = (Get-Command powershell -ErrorAction Stop).Source
$MedisRunner = Join-Path $PSScriptRoot 'run-backup-worker.ps1'
$MedisArguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $MedisRunner + '"'
$MedisIdentity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$MedisTaskName = 'Medis-Backup-' + $MedisIdentity.User.Value
$Existing = Get-ScheduledTask -TaskName $MedisTaskName -ErrorAction SilentlyContinue
if ($Existing -and ($Existing.Actions[0].WorkingDirectory -ne $MedisRoot -or $Existing.Actions[0].Arguments -notin @('scripts/backup-worker.mjs', $MedisArguments))) {
  throw 'Nama task telah digunakan proyek lain; task tidak ditimpa.'
}
$MedisAction = New-ScheduledTaskAction -Execute $MedisShell -Argument $MedisArguments -WorkingDirectory $MedisRoot
$MedisTrigger = New-ScheduledTaskTrigger -AtLogOn -User $MedisIdentity.Name
$MedisPrincipal = New-ScheduledTaskPrincipal -UserId $MedisIdentity.Name -LogonType Interactive -RunLevel Limited
$MedisSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $MedisTaskName -Action $MedisAction -Trigger $MedisTrigger -Principal $MedisPrincipal -Settings $MedisSettings -Description 'Backup terenkripsi Medis lokal; berjalan sebagai pengguna, tanpa hak administrator.' -Force | Out-Null
Write-Output 'Task backup saat login terpasang; jadwal harian diatur dari aplikasi.'
