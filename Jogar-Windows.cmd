@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
 echo Instale Node.js 22.13 ou superior para abrir o jogo.
 pause
 exit /b 1
)
start "" http://localhost:8080
node server.mjs
pause
