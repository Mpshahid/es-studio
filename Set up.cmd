@echo off
rem Downloads what ES Studio needs into this folder. Run it once. Running it again only fetches what is missing.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File tools\setup.ps1
pause
