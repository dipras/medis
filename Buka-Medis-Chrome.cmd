@echo off
setlocal
cd /d "%~dp0"

set "MEDIS_CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "MEDIS_CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined MEDIS_CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "MEDIS_CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined MEDIS_CHROME if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "MEDIS_CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined MEDIS_CHROME (
  echo Google Chrome tidak ditemukan pada lokasi instalasi standar.
  echo Buka Google Chrome lalu kunjungi http://localhost:8080
  pause
  exit /b 1
)

where docker >nul 2>&1
if errorlevel 1 (
  echo Docker tidak ditemukan. Pastikan Docker Desktop sudah terpasang.
  pause
  exit /b 1
)
docker info >nul 2>&1
if errorlevel 1 (
  echo Nyalakan Docker Desktop, lalu jalankan berkas ini kembali.
  pause
  exit /b 1
)

echo Menjalankan LABORATORIUM MANDIRI lokal...
set "MEDIS_AI_ARGS="
if exist "private\ops\ai.native" (
  node scripts\start-local-ai.mjs
  if errorlevel 1 exit /b 1
  set "MEDIS_AI_ARGS=-f docker-compose.ai.yml"
)
set "MEDIS_URL=http://localhost:8080"
if exist "private\ops\https.enabled" (
  set "MEDIS_URL=https://localhost:8443"
  docker compose -f docker-compose.yml %MEDIS_AI_ARGS% -f docker-compose.https.yml --profile https up -d --wait --no-build
) else (
  docker compose -f docker-compose.yml %MEDIS_AI_ARGS% up -d --wait --no-build
)
if errorlevel 1 (
  echo Aplikasi belum berhasil dimulai. Ikuti panduan instalasi dalam README.md.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\start-backup-worker.ps1"

start "" "%MEDIS_CHROME%" "%MEDIS_URL%"
endlocal
