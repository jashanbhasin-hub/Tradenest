@echo off
cd /d "%~dp0"
if not exist node_modules\electron\package.json (echo Put fix.bat in the same folder as setup.bat. & pause & exit /b 1)
for /f %%v in ('node -p "require('./node_modules/electron/package.json').version"') do set V=%%v
echo Downloading Electron %V%, please wait...
curl -L --fail -o "%TEMP%\electron.zip" https://github.com/electron/electron/releases/download/v%V%/electron-v%V%-win32-x64.zip || (echo Download failed. Check your internet. & pause & exit /b 1)
if exist node_modules\electron\dist rmdir /s /q node_modules\electron\dist
mkdir node_modules\electron\dist
echo Unpacking...
"%SystemRoot%\System32\tar.exe" -xf "%TEMP%\electron.zip" -C node_modules\electron\dist || (echo Unpack failed. & pause & exit /b 1)
<nul set /p="electron.exe">node_modules\electron\path.txt
echo Fixed. Starting TradeNest...
call npm start
pause
