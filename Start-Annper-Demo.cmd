@echo off
setlocal
if not defined ANNPER_BROWSER (
  for %%B in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe") do (
    if not defined ANNPER_BROWSER if exist "%%~B" set "ANNPER_BROWSER=%%~B"
  )
)
if not defined ANNPER_BROWSER (
  echo Set ANNPER_BROWSER to the full path of Chrome or Edge.
  pause
  exit /b 1
)
node "%~dp0tests\browser\run.cjs" --demo
if errorlevel 1 pause
