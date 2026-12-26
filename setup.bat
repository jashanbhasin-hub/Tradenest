@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org first, then run this again. & pause & exit /b 1)
call npm install || (echo Install failed. & pause & exit /b 1)
node node_modules\electron\install.js || (echo Electron download failed. & pause & exit /b 1)
echo Done. Double-click start.bat to open TradeNest.
pause
