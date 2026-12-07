@echo off
rem Double-click to play. Starts a tiny local server and opens the game.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (py serve.py) else (python serve.py)
if errorlevel 1 (
  echo.
  echo Could not start. Is Python installed? Get it from https://www.python.org/downloads/
  pause
)
