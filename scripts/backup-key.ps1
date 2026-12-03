param(
  [Parameter(Mandatory=$true)][ValidateSet('export','import')][string]$Action,
  [Parameter(Mandatory=$true)][string]$File
)
$ErrorActionPreference = 'Stop'
$MedisRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$MedisFile = [System.IO.Path]::GetFullPath($File)
$MedisSecret = Read-Host 'Frasa sandi pemulihan (minimal 16 karakter)' -AsSecureString
$MedisPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($MedisSecret)
try {
  $MedisPassphrase = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($MedisPointer)
  if ($MedisPassphrase.Length -lt 16) { throw 'Frasa sandi minimal 16 karakter.' }
  if ($Action -eq 'export') {
    $MedisConfirmation = Read-Host 'Ulangi frasa sandi' -AsSecureString
    $MedisConfirmationPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($MedisConfirmation)
    try {
      if ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($MedisConfirmationPointer) -cne $MedisPassphrase) { throw 'Frasa sandi tidak sama.' }
    } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($MedisConfirmationPointer) }
  }
  Push-Location -LiteralPath $MedisRoot
  $MedisPreviousEncoding = $OutputEncoding
  try {
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    @{passphrase=$MedisPassphrase} | ConvertTo-Json -Compress | & node 'scripts/backup-key.mjs' $Action $MedisFile
    if ($LASTEXITCODE -ne 0) { throw 'Pemindahan kunci gagal; kunci instalasi tidak ditimpa.' }
  } finally { $OutputEncoding = $MedisPreviousEncoding; Pop-Location }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($MedisPointer)
  $MedisPassphrase = $null
}
