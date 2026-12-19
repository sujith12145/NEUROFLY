@echo off
cd /d "%~dp0"
".venv\Scripts\python.exe" -m neurofly.export --rescue
if errorlevel 1 pause
