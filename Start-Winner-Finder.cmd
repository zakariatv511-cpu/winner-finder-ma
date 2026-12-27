@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || goto :missing
where npm >nul 2>nul || goto :missing
node -e "if(Number(process.versions.node.split('.')[0])<22) process.exit(1)"
if errorlevel 1 goto :missing
if not exist "node_modules\.bin\next.cmd" (
  echo Installing the project dependencies...
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto :failed
)
echo Starting Winner Finder on http://localhost:3147
echo Keep this window open. Press Ctrl+C to stop.
set NEXT_TELEMETRY_DISABLED=1
start "" /b node open-local.mjs
call npm run dev -- --port 3147
if errorlevel 1 goto :failed
exit /b 0
:missing
echo Install Node.js 24 from https://nodejs.org/ and open this file again.
pause
exit /b 1
:failed
echo Startup failed. Check the message above and confirm port 3147 is free.
pause
exit /b 1
