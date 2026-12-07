@echo off
cd /d "%~dp0"
".venv\Scripts\python.exe" -m neurofly.launch
if errorlevel 1 pause
