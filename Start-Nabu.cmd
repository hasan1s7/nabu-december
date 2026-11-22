@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  where python >nul 2>nul
  if errorlevel 1 (
    echo Nabu needs Python 3.11 or newer. Install Python with its launcher, then open this file again.
    echo Extract the complete Nabu ZIP to a writable folder before starting.
    pause
    exit /b 1
  )
  python start_local.py %*
) else (
  py -3 start_local.py %*
)
if errorlevel 1 (
  echo Nabu did not start. The error above explains the next step. Existing data has not been reset.
  pause
  exit /b 1
)
