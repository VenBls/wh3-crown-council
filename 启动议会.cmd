@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PORT=37831"
set "COUNCIL_HOME="
set "COUNCIL_FOLIOS="
node tools/service.mjs start
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "http://127.0.0.1:37831/"
exit /b 0
