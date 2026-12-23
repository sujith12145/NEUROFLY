@echo off
cd /d "%~dp0"
wsl.exe -d Ubuntu --exec bash scripts/px4/run.sh all 0.15 6
if errorlevel 1 (
  echo One or more simulations failed. Check the console and the flight reports.
  pause
)
if exist "results\px4\index.html" start "" "results\px4\index.html"
