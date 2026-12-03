$ErrorActionPreference = 'Stop'
$MedisRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$MedisNode = (Get-Command node -ErrorAction Stop).Source
Start-Process -FilePath $MedisNode -ArgumentList 'scripts/backup-worker.mjs' -WorkingDirectory $MedisRoot -WindowStyle Hidden
