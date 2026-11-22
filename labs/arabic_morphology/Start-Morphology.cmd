@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto plainpython
py -3 lab.py serve
goto done
:plainpython
python lab.py serve
:done
if errorlevel 1 pause
