@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo   HIGEN QUALITY LAB - STARTUP
echo ========================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node.js 20 or newer first.
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js with npm included.
  pause
  exit /b 1
)

if not exist "node_modules\playwright\package.json" (
  echo [1/3] Installing project dependencies...
  call npm install
  if errorlevel 1 goto failed
) else (
  echo [1/3] Dependencies already installed.
)

echo [2/3] Ensuring Chromium, Firefox and WebKit are installed...
call npm run setup
if errorlevel 1 goto failed

echo [3/3] Starting Higen...
echo Open http://localhost:5173 in your browser.
call npm run dev
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo [ERROR] Startup failed. Read the error above, then check README.md.
pause
exit /b 1
