@echo off
chcp 65001 >nul
title YanTai Paper Station
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node 18+ first.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INIT] Installing dependencies, please wait...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your network and retry.
    pause
    exit /b 1
  )
)

if not exist "web\dist" (
  echo [INIT] Building web UI...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
  )
)

rem If service already running, just open the browser
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  echo Service already running. Opening http://127.0.0.1:8790 ...
  start "" "http://127.0.0.1:8790"
  timeout /t 2 >nul
  exit /b 0
)

echo Starting: http://127.0.0.1:8790  (close this window to stop)
start "" "http://127.0.0.1:8790"
node server\index.mjs
pause
