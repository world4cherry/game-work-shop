@echo off
setlocal
cd /d "%~dp0.." || exit /b 1
if not exist "workshop\node_modules\.bin\tsx.cmd" (
  call npm run setup || exit /b 1
)
call npm run build || exit /b 1
call npm run workbench -- --local --open
exit /b %errorlevel%
