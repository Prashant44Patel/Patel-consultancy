@echo off
title Tally cloud helper
echo Starting the Tally cloud helper...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0helper.ps1"
echo.
echo The helper has stopped. If it did not start at all, send a photo of this window.
pause
