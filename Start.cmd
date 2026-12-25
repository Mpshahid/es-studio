@echo off
rem Starts ES Studio in the background, if it is not running yet, and opens the page. Closing the page does not stop it.
cd /d "%~dp0"
powershell -NoProfile -Command "function Up { try { [void](Invoke-RestMethod http://localhost:4780/api/live -TimeoutSec 3); $true } catch { $false } }; if (-not (Up)) { Start-Process node -ArgumentList 'server.js' -WindowStyle Hidden; $n = 0; while (-not (Up) -and $n -lt 20) { Start-Sleep -Milliseconds 500; $n++ } }; if (Up) { if (-not $env:ES_NO_PAGE) { Start-Process http://localhost:4780/ } } else { Write-Host 'ES Studio did not start. Look in studio.log in this folder.'; exit 1 }"
if errorlevel 1 pause
