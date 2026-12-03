param([switch]$TrustLocalCA, [Parameter(Mandatory=$true)][string]$ExpectedFingerprint)
$ErrorActionPreference = 'Stop'
$MedisRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $MedisRoot
$MedisCertificatePath = Join-Path $MedisRoot 'private/medis-local-root.crt'
$MedisPem = [System.IO.File]::ReadAllText($MedisCertificatePath)
$MedisDer = [Convert]::FromBase64String(($MedisPem -replace '-----[^-]+-----','' -replace '\s',''))
$MedisCertificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList @(,$MedisDer)
$MedisHash = [System.Security.Cryptography.SHA256]::Create()
try { $MedisFingerprint = [BitConverter]::ToString($MedisHash.ComputeHash($MedisCertificate.RawData)).Replace('-',':') } finally { $MedisHash.Dispose() }
if ($MedisFingerprint -ne $ExpectedFingerprint.ToUpperInvariant()) { throw 'Sidik sertifikat berbeda; kepercayaan tidak dipasang.' }
if (!$TrustLocalCA) { throw 'Kepercayaan CA memerlukan persetujuan eksplisit: gunakan -TrustLocalCA setelah meninjau sidik sertifikat.' }
docker compose -f docker-compose.yml -f docker-compose.https.yml --profile https up -d --no-build --wait
if ($LASTEXITCODE -ne 0) { throw 'Layanan HTTPS belum siap.' }
$MedisNode = (Get-Command node -ErrorAction Stop).Source
& $MedisNode 'scripts/check-https.mjs'
if ($LASTEXITCODE -ne 0) { throw 'Sertifikat layanan tidak sesuai CA atau layanan tidak sehat; CA belum dipasang.' }
Import-Certificate -FilePath $MedisCertificatePath -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
[System.IO.File]::WriteAllText((Join-Path $MedisRoot 'private/ops/https.enabled'), $MedisFingerprint)
Write-Output 'HTTPS aktif pada https://localhost:8443; CA dipercaya hanya oleh akun Windows saat ini.'
