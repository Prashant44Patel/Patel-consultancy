@echo off
rem Starts the app and opens it. Keep this window open while you work.
cd /d "%~dp0"
set "NODE=%~dp0..\.tools\node\node.exe"
if not exist "%NODE%" set "NODE=node"
start "" http://localhost:8080/
"%NODE%" serve.js
pause
