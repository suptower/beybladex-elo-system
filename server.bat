@echo off

cd /d "%~dp0docs"

@REM Start local documentation server
start "Documentation Server" cmd /k "python -m http.server 8000"

@REM Give the server a moment to start
timeout /t 2 /nobreak >nul

@REM Open Vivaldi in private mode
start "" "C:\Users\Arda\AppData\Local\Vivaldi\Application\vivaldi.exe" --incognito http://localhost:8000