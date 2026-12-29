@echo off
rem Starts the team version on the office computer. Keep this window open while people work.
cd /d "%~dp0"
set "NODE=%~dp0..\.tools\node\node.exe"
if not exist "%NODE%" set "NODE=node"
start "" http://localhost:8090/
"%NODE%" team\server.js
pause
