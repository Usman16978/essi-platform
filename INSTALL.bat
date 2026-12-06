@echo off
setlocal
cd /d "%~dp0"
title ACC Automation - Install

echo ============================================
echo   ACC Automation - one-time setup
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install it from https://nodejs.org first.
  pause
  exit /b 1
)

echo Installing packages (this takes a few minutes on the first run)...
call npm install --include=dev
if errorlevel 1 (
  echo Install failed. Check the messages above.
  pause
  exit /b 1
)

if not exist "server\.env" (
  if exist ".env.example" (
    echo Creating server\.env from the template...
    copy /Y ".env.example" "server\.env" >nul
    echo Remember to fill ADMIN_EMAIL, ADMIN_PASSWORD and MONGODB_URI in server\.env
  )
)

echo.
echo Setup finished. Double-click START.bat to run the dashboard.
pause
