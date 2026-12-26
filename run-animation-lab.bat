@echo off
cd /d "%~dp0"
py -3 server.py
if errorlevel 1 (
  echo.
  echo Could not start the Animation Lab server.
  echo Make sure Python 3 is installed and available as "py".
  pause
)
