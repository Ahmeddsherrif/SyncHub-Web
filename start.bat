@echo off
setlocal
set "NODE_PATH=%~dp0..\libraries\node_modules"
if not exist "%~dp0..\libraries\node_modules\.bin\electron.cmd" (
    echo Dependencies are missing. Run manager.bat and choose option 1 first.
    pause
    exit /b 1
)
call "%~dp0..\libraries\node_modules\.bin\electron.cmd" "%~dp0" %*
