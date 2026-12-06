@echo off
setlocal
title ACC Automation - Stop

echo Stopping ACC Automation (ports 4000 and 5173)...

for %%P in (4000 5173) do (
  for /f "tokens=5" %%A in ('netstat -ano ^| findstr /r /c:":%%P .*LISTENING"') do (
    echo   killing process %%A on port %%P
    taskkill /PID %%A /F >nul 2>nul
  )
)

echo.
echo Done. You can close this window.
timeout /t 3 >nul
