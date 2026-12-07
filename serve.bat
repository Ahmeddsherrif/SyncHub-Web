@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js was not found. Install the LTS version from nodejs.org.
    pause
    exit /b 1
)
node serve.js %1
pause
