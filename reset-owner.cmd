@echo off
rem For the owner only, at the office computer: gives a temporary password and unlinks the phone.
cd /d "%~dp0"
set "NODE=%~dp0..\.tools\node\node.exe"
if not exist "%NODE%" set "NODE=node"
set /p OK=This resets the owner's sign-in. Type YES to continue:
if /i "%OK%"=="YES" "%NODE%" team\server.js --reset-owner
pause
