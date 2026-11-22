@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python tools\download_lexama_dictionary.py %*
) else (
  py -3 tools\download_lexama_dictionary.py %*
)
if errorlevel 1 (
  echo Dictionary setup did not finish. Follow the message above and retry.
  pause
  exit /b 1
)
echo Dictionary setup is complete. Open Start-Nabu.cmd to start the app.
pause
