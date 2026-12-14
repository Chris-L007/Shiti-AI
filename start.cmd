@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22 || major===22 && minor>=14 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 22.14+ required. Please install Node.js LTS.
  goto fail
)
node -e "require('express');require('katex')" >nul 2>&1
if errorlevel 1 (
  where npm.cmd >nul 2>&1
  if errorlevel 1 (
    call pnpm.cmd install --node-linker=hoisted
  ) else (
    call npm.cmd install --omit=dev
  )
  if errorlevel 1 goto fail
)
node server.js
if errorlevel 1 goto fail
exit /b 0
:fail
pause
exit /b 1
