@echo off
setlocal
cd /d "%~dp0"
title ACC Automation - Start

echo ============================================
echo   ACC Automation - starting the dashboard
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install it from https://nodejs.org then run this again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First run: installing packages, this takes a few minutes...
  call npm install --include=dev
  if errorlevel 1 (
    echo Install failed. Check the messages above.
    pause
    exit /b 1
  )
)

if not exist "server\.env" (
  if exist ".env.example" (
    echo Creating server\.env from the template...
    copy /Y ".env.example" "server\.env" >nul
  )
)

REM Free the ports first, so a previous run can never block this one.
for %%P in (4000 5173) do (
  for /f "tokens=5" %%A in ('netstat -ano ^| findstr /r /c:":%%P .*LISTENING"') do (
    taskkill /PID %%A /F >nul 2>nul
  )
)

echo Building the dashboard (about 10 seconds)...
call npm run build
if errorlevel 1 (
  echo Build failed. Check the messages above.
  pause
  exit /b 1
)

echo Starting the dashboard on one stable address...
echo   Dashboard: http://localhost:4000
echo.

echo Keep this window open. Close it to stop everything.
echo.

start "" cmd /c "timeout /t 4 >nul & start http://localhost:4000"
call npm start

echo.
echo Server stopped.
pause
