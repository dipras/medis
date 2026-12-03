$ErrorActionPreference = 'Stop'
$MedisRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$MedisNode = (Get-Command node -ErrorAction Stop).Source
Set-Location -LiteralPath $MedisRoot
& $MedisNode 'scripts/backup-worker.mjs'
exit $LASTEXITCODE
