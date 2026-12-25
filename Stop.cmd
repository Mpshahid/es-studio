@echo off
rem Stops the background program. A search that is still running is lost.
powershell -NoProfile -Command "try { [void](Invoke-RestMethod http://localhost:4780/api/quit -Method Post -ContentType 'application/json' -Headers @{ Origin = 'http://localhost:4780' } -Body '{}'); 'ES Studio is stopped.' } catch { 'ES Studio was not running.' }; Start-Sleep 2"
