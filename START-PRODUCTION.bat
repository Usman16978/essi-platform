@echo off
setlocal
cd /d "%~dp0"
title ACC Automation - Production

echo Building the dashboard and running it on one port...
echo.

if not exist "node_modules" call npm install --include=dev
if not exist "server\.env" if exist ".env.example" copy /Y ".env.example" "server\.env" >nul

call npm run build
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)

set NODE_ENV=production
start "" cmd /c "timeout /t 5 >nul & start http://localhost:4000"
call npm start
pause
