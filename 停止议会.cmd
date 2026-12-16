@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PORT=37831"
set "COUNCIL_HOME="
set "COUNCIL_FOLIOS="
node tools/service.mjs stop
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
