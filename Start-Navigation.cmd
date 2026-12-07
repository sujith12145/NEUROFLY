@echo off
cd /d "%~dp0"
set OPENBLAS_NUM_THREADS=1
".venv\Scripts\python.exe" -m neurofly.navigation_desktop
if errorlevel 1 pause
